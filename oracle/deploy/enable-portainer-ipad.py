#!/usr/bin/env python3
"""Publish the existing Portainer through the existing verified HTTPS vhost.

Run as root on link-base-cloud: python3 enable-portainer-ipad.py --apply
Without --apply this only checks prerequisites and prints the Nginx diff.
No passwords are changed and no images, data volumes, or API services are removed.
"""
import argparse
import difflib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time

DOMAIN = "linkbase.freemyip.com"
SITE = Path("/etc/nginx/sites-enabled/link-base-hostname-" + DOMAIN)
MARKER = "# linkbase-portainer-ipad-v1"
ROUTES = r'''
    # linkbase-portainer-ipad-v1
    location = /portainer { return 308 /portainer/; }
    location ^~ /portainer/ {
        proxy_pass https://127.0.0.1:9443/;
        proxy_ssl_protocols TLSv1.2 TLSv1.3;
        proxy_http_version 1.1;
        proxy_set_header Host $http_host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
        proxy_buffering off;
        proxy_redirect off;
    }
'''


def run(*args, check=True):
    result = subprocess.run(args, text=True, capture_output=True, timeout=90)
    if check and result.returncode:
        # Never print docker inspect contents or private configuration.
        raise RuntimeError("Command failed: " + args[0] + " " + args[1])
    return result


def tokens(source):
    """Tokenize Nginx syntax without treating quoted/comment braces as blocks."""
    pattern = r'''\s+|\#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[{};]|[^\s{};#"']+'''
    for match in re.finditer(pattern, source):
        value = match.group()
        if not value.isspace() and not value.startswith("#"):
            yield value, match.start(), match.end()


def patch_site(source):
    if MARKER in source:
        raise RuntimeError("This route is already configured; no changes made.")
    if "/portainer" in source:
        raise RuntimeError("An existing Portainer route needs review; no changes made.")
    stack, statement, candidates = [], [], []
    for value, start, end in tokens(source):
        if value == "{":
            stack.append({"header": statement, "open": end, "directives": []})
            statement = []
        elif value == ";":
            if stack:
                stack[-1]["directives"].append(statement)
            statement = []
        elif value == "}":
            if not stack:
                raise RuntimeError("Unbalanced Nginx config")
            block = stack.pop()
            if block["header"] == ["server"] and not stack:
                names = [d[1:] for d in block["directives"] if d[:1] == ["server_name"]]
                listens = [d[1:] for d in block["directives"] if d[:1] == ["listen"]]
                named = any(DOMAIN in [v.strip("\"'") for v in n] for n in names)
                tls = any("ssl" in n and any(v == "443" or v.endswith(":443") for v in n) for n in listens)
                if named and tls:
                    candidates.append(block["open"])
            statement = []
        else:
            statement.append(value)
    if stack or len(candidates) != 1:
        raise RuntimeError("Expected exactly one explicit HTTPS server for " + DOMAIN)
    index = candidates[0]
    return source[:index] + ROUTES + source[index:]


def request(path, local_portainer=False):
    if local_portainer:
        # Only the existing loopback service uses its self-signed certificate.
        # Public HTTPS tests below ALWAYS use the system trust store.
        args = ["curl", "--silent", "--show-error", "--insecure", "--max-time", "10",
                "--noproxy", "*", "-w", "\n%{http_code}", "https://127.0.0.1:9443" + path]
    else:
        args = ["curl", "--silent", "--show-error", "--max-time", "15", "--noproxy", "*",
                "--resolve", DOMAIN + ":443:127.0.0.1", "-w", "\n%{http_code}",
                "https://" + DOMAIN + path]
    response = run(*args)
    body, status = response.stdout.rsplit("\n", 1)
    return int(status), body


def verify_public_once():
    status, body = request("/api/v1/linkbase/health")
    if status != 200 or json.loads(body).get("ok") is not True:
        raise RuntimeError("LINK BASE health verification failed (HTTP " + str(status) + ")")
    status, body = request("/portainer/api/status")
    if status != 200 or not isinstance(json.loads(body), dict):
        raise RuntimeError("Portainer /portainer/api/status failed (HTTP " + str(status) + ")")
    status, body = request("/portainer/")
    if status != 200 or "portainer" not in body.lower():
        raise RuntimeError("Portainer HTML verification failed (HTTP " + str(status) + ")")
    # An unauthenticated request must not gain access to the Docker environments.
    status, _ = request("/portainer/api/endpoints")
    if status not in (401, 403):
        raise RuntimeError("Portainer authentication verification failed (HTTP " + str(status) + ")")


def verify_public(attempts=1):
    # Nginx reload returns before its replacement workers have taken over.
    # Retry the whole check without accepting a failed or unauthenticated route.
    last_error = None
    for attempt in range(attempts):
        try:
            verify_public_once()
            return
        except (RuntimeError, ValueError) as error:
            last_error = error
            if attempt + 1 < attempts:
                time.sleep(1)
    raise RuntimeError(str(last_error))


def connection_diagnostics():
    # Only statuses for fixed public URLs; no logs, tokens or response bodies.
    for label, path, local in [
        ("backend-status", "/api/status", True),
        ("backend-admin-check", "/api/users/admin/check", True),
        ("proxy-status", "/portainer/api/status", False),
        ("proxy-html", "/portainer/", False),
    ]:
        try:
            status, _ = request(path, local_portainer=local)
            print("DIAGNOSTIC " + label + " HTTP " + str(status), file=sys.stderr)
        except Exception:
            print("DIAGNOSTIC " + label + " connection failed", file=sys.stderr)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    if os.geteuid() != 0:
        raise RuntimeError("Run with sudo on the existing Oracle server")
    for executable in ("docker", "nginx", "curl", "systemctl"):
        if not shutil.which(executable):
            raise RuntimeError("Missing prerequisite: " + executable)
    run("nginx", "-t")
    site = SITE.resolve(strict=True)
    source = site.read_text()
    container = json.loads(run("docker", "inspect", "portainer").stdout)[0]
    cfg, host = container["Config"], container["HostConfig"]
    command = cfg.get("Cmd") or []
    if MARKER in source and command == ["--base-url", "/portainer"]:
        verify_public()
        print("ALREADY READY: https://" + DOMAIN + "/portainer/")
        return
    updated = patch_site(source)
    if not container["State"]["Running"]:
        raise RuntimeError("The original Portainer must be running before setup")
    if not re.match(r"^portainer/portainer-ce(?=[:@]|$)", cfg.get("Image", "")):
        raise RuntimeError("Unexpected Portainer image; no changes made")
    if command or cfg.get("Entrypoint") != ["/portainer"]:
        raise RuntimeError("Custom Portainer arguments need review; no changes made")
    if host.get("NetworkMode") not in ("default", "bridge"):
        raise RuntimeError("Custom container network needs review")
    if any(k.startswith("com.docker.compose.") for k in (cfg.get("Labels") or {})):
        raise RuntimeError("Compose-managed Portainer needs a Compose configuration change")
    if host.get("Privileged") or host.get("CapAdd") or host.get("Devices"):
        raise RuntimeError("Unexpected container privileges; no changes made")
    if host.get("RestartPolicy", {}).get("Name") != "always":
        raise RuntimeError("Unexpected restart policy; no changes made")
    ports = host.get("PortBindings") or {}
    if ports != {"9443/tcp": [{"HostIp": "127.0.0.1", "HostPort": "9443"}]}:
        raise RuntimeError("Unexpected Portainer port bindings; no changes made")
    mounts = container.get("Mounts", [])
    expected = {(m["Type"], m.get("Name") or m["Source"], m["Destination"], m["RW"]) for m in mounts}
    if len(mounts) != 2 or expected != {
        ("volume", "portainer_data", "/data", True),
        ("bind", "/var/run/docker.sock", "/var/run/docker.sock", True),
    }:
        raise RuntimeError("Unexpected Portainer mounts; no changes made")
    status, _ = request("/api/users/admin/check", local_portainer=True)
    if status != 204:
        raise RuntimeError("Existing Portainer administrator could not be verified; no public route added")
    status, body = request("/api/v1/linkbase/health")
    if status != 200 or json.loads(body).get("ok") is not True:
        raise RuntimeError("Existing public HTTPS/API must be healthy before setup")
    if not args.apply:
        print("".join(difflib.unified_diff(source.splitlines(True), updated.splitlines(True),
                                        fromfile="existing-nginx", tofile="ipad-nginx")))
        print("CHECK ONLY: add --apply to configure the existing host")
        return
    print("Preflight passed. Configuring Portainer HTTPS access...", flush=True)
    backup_dir = Path("/root/linkbase-portainer-ipad-" + time.strftime("%Y%m%d-%H%M%S"))
    backup_dir.mkdir(mode=0o700)
    backup = backup_dir / "nginx.before"
    shutil.copy2(site, backup)
    os.chmod(backup, 0o600)
    old_name = "portainer-before-ipad-" + time.strftime("%Y%m%d%H%M%S")
    renamed = created = config_changed = False
    try:
        run("docker", "stop", "portainer")
        run("docker", "rename", "portainer", old_name)
        renamed = True
        create = ["docker", "create", "--name", "portainer", "--restart=always",
                  "-p", "127.0.0.1:9443:9443", "-v", "/var/run/docker.sock:/var/run/docker.sock",
                  "-v", "portainer_data:/data"]
        for item in cfg.get("Env") or []:
            create.extend(["--env", item])
        for key, value in (cfg.get("Labels") or {}).items():
            create.extend(["--label", key + "=" + value])
        if cfg.get("User"):
            create.extend(["--user", cfg["User"]])
        create.extend([container["Image"], "--base-url", "/portainer"])
        run(*create)
        created = True
        run("docker", "start", "portainer")
        for attempt in range(20):
            try:
                status, _ = request("/api/users/admin/check", local_portainer=True)
                if status == 204:
                    break
            except (RuntimeError, ValueError):
                pass
            time.sleep(1)
        else:
            raise RuntimeError("Portainer did not become ready")
        # Preserve existing inode, ownership and mode, including a symlink target.
        config_changed = True
        site.write_text(updated)
        run("nginx", "-t")
        run("systemctl", "reload", "nginx")
        verify_public(attempts=15)
    except BaseException:
        if config_changed:
            connection_diagnostics()
        failures = []
        if config_changed:
            try:
                shutil.copyfile(backup, site)
                run("nginx", "-t")
                run("systemctl", "reload", "nginx")
            except Exception:
                failures.append("Restore Nginx from " + str(backup))
        replacement_stopped = not created
        if created:
            try:
                run("docker", "stop", "portainer")
                replacement_stopped = True
                run("docker", "rename", "portainer", old_name + "-failed")
            except Exception:
                failures.append("Stop the replacement Portainer before starting the original")
        if renamed and replacement_stopped:
            try:
                run("docker", "rename", old_name, "portainer")
                run("docker", "start", "portainer")
            except Exception:
                failures.append("Restart original container: " + old_name)
        elif not renamed:
            run("docker", "start", "portainer", check=False)
        if failures:
            print("MANUAL RECOVERY REQUIRED: " + "; ".join(failures), file=sys.stderr)
        else:
            print("Changes rolled back to the previous configuration.", file=sys.stderr)
        raise
    print("READY: https://" + DOMAIN + "/portainer/")
    print("Use your EXISTING Portainer username and password.")
    print("API health, trusted HTTPS and unauthenticated access checks passed.")
    print("Stopped original container kept as: " + old_name)
    print("Nginx backup: " + str(backup))
    print("iPad login and the authenticated container console still need a real browser check.")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("STOPPED: " + str(error), file=sys.stderr)
        sys.exit(1)
