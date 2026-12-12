#!/usr/bin/env python3
"""Refresh an unmodified core deployment using a new private snapshot.

Run as root from the extracted bundle directory. No app passwords are changed.
Existing demo services and production Sheets are retained. No firewall changes.
"""
import hashlib
import hmac
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request

DOMAIN = 'linkbase.freemyip.com'
PORT = 18085
NAME = 'linkbase-core-api-refresh-v2'
DATA = Path('/var/lib/linkbase-core-data-refresh-v2')
PRIVATE = Path('/var/lib/linkbase-core-private-refresh-v2')
SITE = Path('/etc/nginx/sites-enabled/link-base-hostname-' + DOMAIN)


def run(*args, check=True):
    r = subprocess.run(args, capture_output=True, text=True, timeout=120)
    if check and r.returncode:
        raise RuntimeError('Command failed: ' + args[0] + ' ' + args[1])
    return r


def patch(source):
    pattern = r'location\s*=\s*/api/v1/linkbase/core/rpc\s*\{[^{}]*\}'
    matches = list(re.finditer(pattern, source))
    if len(matches) != 1:
        raise RuntimeError('Expected one existing core RPC route; no changes made')
    match = matches[0]
    block = match.group()
    target = 'proxy_pass http://127.0.0.1:18084;'
    if block.count(target) != 1:
        raise RuntimeError('Existing core route differs; no changes made')
    updated = block.replace(target, 'proxy_pass http://127.0.0.1:18085;')
    return source[:match.start()] + updated + source[match.end():]


def signed_request(gas, op, public=False):
    nonce = secrets.token_hex(16)
    proof = dict(v=1, aud='linkbase-oracle-core-v1', iss=gas['ORACLE_CORE_ISSUER'],
                 datasetId=gas['ORACLE_CORE_DATASET_ID'], iat=int(time.time()*1000), nonce=nonce, op=op, args={})
    payload = json.dumps(proof, separators=(',', ':'), ensure_ascii=False)
    envelope = json.dumps({'payload': payload, 'signature': hmac.new(
        gas['ORACLE_CORE_SHARED_KEY'].encode(), payload.encode(), hashlib.sha256).hexdigest()}).encode()
    url = ('https://' + DOMAIN if public else 'http://127.0.0.1:' + str(PORT)) + '/api/v1/linkbase/core/rpc'
    if public:
        # Exercise the actual HTTPS vhost with normal certificate validation,
        # without relying on public-IP hairpin routing inside the Oracle VM.
        r = subprocess.run(['curl', '--fail', '--silent', '--show-error', '--max-time', '20',
                            '--noproxy', '*', '--resolve', DOMAIN+':443:127.0.0.1',
                            '-H', 'Content-Type: application/json', '--data-binary', '@-', url],
                           input=envelope, capture_output=True, timeout=30)
        if r.returncode:
            raise RuntimeError('Signed HTTPS core API verification failed (curl '+str(r.returncode)+')')
        data = json.loads(r.stdout)
        if not data.get('ok') or data.get('datasetId') != gas['ORACLE_CORE_DATASET_ID'] or data.get('nonce') != nonce or data.get('op') != op:
            raise RuntimeError('Core API response identity mismatch')
        return data['result']
    req = urllib.request.Request(url, data=envelope, headers={'Content-Type': 'application/json'})
    # Public HTTPS always uses certificate verification. No CORS relaxation.
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(req, timeout=20) as response:
            data = json.load(response)
    except urllib.error.HTTPError as error:
        raise RuntimeError('Core API returned HTTP ' + str(error.code)) from None
    if not data.get('ok') or data.get('datasetId') != gas['ORACLE_CORE_DATASET_ID'] or data.get('nonce') != nonce or data.get('op') != op:
        raise RuntimeError('Core API response identity mismatch')
    return data['result']


def verify(gas, expected, public=False):
    for op, result in expected.items():
        if signed_request(gas, op, public) != result:
            raise RuntimeError('Full record mismatch: ' + op)


def assert_original_data():
    import sqlite3
    baseline_path = Path('/home/ubuntu/linkbase-core-refresh/core.sqlite')
    if not baseline_path.is_file():
        raise RuntimeError('Original installed database snapshot missing; no changes made')
    old = sqlite3.connect('file:/var/lib/linkbase-core-data-refresh/core.sqlite?mode=ro', uri=True)
    baseline = sqlite3.connect('file:'+str(baseline_path)+'?mode=ro', uri=True)
    try:
        for table, order in [('core_records','collection,position'), ('core_favorites','position'), ('core_views','link_id'), ('core_identity','slot')]:
            query = 'SELECT * FROM '+table+' ORDER BY '+order
            if old.execute(query).fetchall() != baseline.execute(query).fetchall():
                raise RuntimeError('Existing Oracle data changed; reconciliation required: '+table)
        if old.execute('SELECT count(*) FROM core_view_events').fetchone()[0]:
            raise RuntimeError('Existing Oracle view events require reconciliation')
    finally:
        old.close()
        baseline.close()


def main():
    if os.geteuid() != 0:
        raise RuntimeError('Run this installer with sudo')
    bundle = Path(__file__).resolve().parent
    manifest = json.loads((bundle/'manifest.json').read_text())
    if manifest.get('format') != 'linkbase-core-install-v1':
        raise RuntimeError('Invalid bundle manifest')
    original_db = bundle/'core.sqlite'
    if hashlib.sha256(original_db.read_bytes()).hexdigest() != manifest['databaseSha256']:
        raise RuntimeError('Database checksum mismatch')
    expected = json.loads((bundle/'expected.json').read_text())
    template = json.loads((bundle/'setup-template.json').read_text())
    gas = dict(ORACLE_CORE_ENABLED='1', ORACLE_CORE_ENGAGEMENT_ENABLED='1',
               ORACLE_CORE_API_ORIGIN='https://'+DOMAIN,
               ORACLE_CORE_DATASET_ID=template['datasetId'],
               ORACLE_CORE_ISSUER='linkbase-core-'+secrets.token_hex(12),
               ORACLE_CORE_SHARED_KEY=secrets.token_hex(32))
    # Retain the already configured signing identity. No key export or rotation.
    old_env = dict(line.split('=', 1) for line in Path('/var/lib/linkbase-core-private-refresh/server.env').read_text().splitlines())
    for key in ['ORACLE_CORE_ISSUER', 'ORACLE_CORE_SHARED_KEY']:
        gas[key] = old_env[key]
    if not re.fullmatch('[a-f0-9]{64}', gas['ORACLE_CORE_SHARED_KEY']):
        raise RuntimeError('Invalid existing signing key')
    assert_original_data()
    env = dict(NODE_ENV='production', HOST='0.0.0.0', PORT='8080', ALLOWED_ORIGINS='',
               ORACLE_CORE_ENABLED='1', ORACLE_CORE_DB='/app/core/core.sqlite',
               **{k: gas[k] for k in ['ORACLE_CORE_DATASET_ID', 'ORACLE_CORE_ISSUER', 'ORACLE_CORE_SHARED_KEY']})
    if DATA.exists() or PRIVATE.exists() or run('docker', 'inspect', NAME, check=False).returncode == 0:
        raise RuntimeError('Existing core deployment found; no database overwritten')
    with socket.socket() as s:
        if s.connect_ex(('127.0.0.1', PORT)) == 0:
            raise RuntimeError('Port already in use')
    image = json.loads(run('docker', 'inspect', 'linkbase-api-git-api-1').stdout)[0]['Image']
    uid = int(run('docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'id', image, '-u').stdout.strip())
    gid = int(run('docker', 'run', '--rm', '--network', 'none', '--entrypoint', 'id', image, '-g').stdout.strip())
    if uid == 0:
        raise RuntimeError('An unprivileged API image is required')
    run('nginx', '-t')
    site = SITE.resolve(strict=True)
    before = site.read_text()
    after = patch(before)
    PRIVATE.mkdir(mode=0o700)
    backup = PRIVATE/'nginx.before'
    shutil.copy2(site, backup)
    os.chmod(backup, 0o600)
    envfile = PRIVATE/'server.env'
    envfile.touch(mode=0o600, exist_ok=False)
    envfile.write_text(''.join(k+'='+v+'\n' for k, v in env.items()))
    gasfile = PRIVATE/'gas-properties.json'
    gasfile.touch(mode=0o600, exist_ok=False)
    gasfile.write_text(json.dumps({'properties': gas, 'source': template['source'],
                                  'expected': template['expected']}, separators=(',', ':')))
    DATA.mkdir(mode=0o700)
    shutil.copyfile(original_db, DATA/'core.sqlite')
    os.chmod(DATA/'core.sqlite', 0o600)
    os.chown(DATA, uid, gid)
    os.chown(DATA/'core.sqlite', uid, gid)
    created = changed = stopped_old = False
    try:
        run('docker', 'create', '--name', NAME, '--restart', 'unless-stopped',
            '--read-only', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true',
            '--pids-limit', '128', '--memory', '384m', '--cpus', '1',
            '-p', '127.0.0.1:'+str(PORT)+':8080', '--env-file', str(PRIVATE/'server.env'),
            '--mount', 'type=bind,src='+str(DATA)+',dst=/app/core', image)
        created = True
        run('docker', 'start', NAME)
        for attempt in range(20):
            try:
                verify(gas, expected)
                break
            except (OSError, RuntimeError, ValueError):
                if attempt == 19:
                    raise
                time.sleep(1)
        run('docker', 'stop', 'linkbase-core-api-refresh')
        stopped_old = True
        assert_original_data()
        changed = True
        site.write_text(after)
        run('nginx', '-t')
        run('systemctl', 'reload', 'nginx')
        for attempt in range(15):
            try:
                verify(gas, expected, public=True)
                break
            except (OSError, RuntimeError, ValueError):
                if attempt == 14:
                    raise
                time.sleep(1)
    except BaseException:
        if stopped_old:
            run('docker', 'start', 'linkbase-core-api-refresh')
        if changed:
            shutil.copyfile(backup, site)
            run('nginx', '-t')
            run('systemctl', 'reload', 'nginx')
        if created:
            run('docker', 'stop', NAME, check=False)
        print('Stopped. Previous route restored; prepared data and any stopped container retained.', file=sys.stderr)
        raise
    print('ORACLE CORE READY: trusted HTTPS and signed API full-record comparison passed.')
    print('Next copy /var/lib/linkbase-core-private-refresh-v2/gas-properties.json into the GAS ORACLE_SETUP_JSON property, then run finishOracleSetup.')
    print('Existing demo/API services and original Sheets are unchanged.')


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print('STOPPED: ' + str(error), file=sys.stderr)
        sys.exit(1)
