#!/usr/bin/env python3
"""Allow Google's published IPv4 ranges to existing HTTPS; preserve all other rules."""
import argparse
import ipaddress
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import urllib.request

CHAIN = 'LINKBASE_GAS_HTTPS'
ROOT = Path('/var/lib/linkbase-gas-https')
URL = 'https://www.gstatic.com/ipranges/goog.json'
SCRIPT = Path('/usr/local/sbin/linkbase-gas-https.py')
UNIT = Path('/etc/systemd/system/linkbase-gas-https.service')

def run(args, data=None):
    r = subprocess.run(args, input=data, text=True, capture_output=True, timeout=45)
    if r.returncode:
        raise RuntimeError('Command failed: '+args[0]+' '+r.stderr[:200])
    return r.stdout

def networks(document):
    items = document.get('prefixes')
    if not isinstance(items, list) or not 10 <= len(items) <= 5000:
        raise ValueError('Unexpected Google prefix list')
    result = []
    for item in items:
        if 'ipv4Prefix' not in item:
            continue
        n = ipaddress.IPv4Network(item['ipv4Prefix'], strict=True)
        if n.prefixlen < 8 or not n.is_global:
            raise ValueError('Non-public or overbroad network rejected')
        result.append(n)
    result = list(ipaddress.collapse_addresses(result))
    if not 5 <= len(result) <= 2000:
        raise ValueError('Unexpected IPv4 prefix count')
    return [str(n) for n in result]

def rules(prefixes, existing):
    lines = ['*filter']
    if not existing:
        lines.append('-N '+CHAIN)
    lines.append('-F '+CHAIN)
    lines.extend('-A '+CHAIN+' -s '+n+' -j ACCEPT' for n in prefixes)
    lines.extend(['-A '+CHAIN+' -j RETURN', 'COMMIT', ''])
    return '\n'.join(lines)

def main():
    p = argparse.ArgumentParser()
    p.add_argument('--cached', action='store_true')
    args = p.parse_args()
    if os.geteuid() != 0:
        raise RuntimeError('Run with sudo')
    if args.cached:
        data = (ROOT/'goog.json').read_bytes()
    else:
        # HTTPS certificate validation stays enabled; no credentials involved.
        with urllib.request.urlopen(URL, timeout=30) as r:
            if r.status != 200 or r.geturl() != URL:
                raise RuntimeError('Unexpected Google download response')
            data = r.read(1024*1024+1)
        if len(data) > 1024*1024:
            raise ValueError('Google prefix list too large')
    prefixes = networks(json.loads(data))
    ROOT.mkdir(mode=0o700, exist_ok=True)
    before = run(['iptables-save', '-t', 'filter'])
    if not args.cached:
        backup = ROOT/('filter-before-'+str(time.time_ns())+'.rules')
        backup.touch(mode=0o600, exist_ok=False)
        backup.write_text(before)
    existing = any(line.startswith(':'+CHAIN+' ') for line in before.splitlines())
    update = rules(prefixes, existing)
    run(['iptables-restore', '--test', '--noflush'], update)
    run(['iptables-restore', '--wait', '10', '--noflush'], update)
    jump = ['INPUT','-p','tcp','--dport','443','-m','conntrack','--ctstate','NEW','-m','comment','--comment','linkbase-gas-https','-j',CHAIN]
    check = subprocess.run(['iptables','-w','10','-C']+jump, capture_output=True, timeout=20)
    if check.returncode:
        run(['iptables','-w','10','-I','INPUT','1']+jump[1:])
    if not args.cached:
        cache = ROOT/'goog.json'
        cache.touch(mode=0o600, exist_ok=True)
        cache.write_bytes(data)
        content = Path(__file__).read_bytes()
        SCRIPT.write_bytes(content)
        SCRIPT.chmod(0o700)
        UNIT.write_text('[Unit]\nDescription=LINK BASE Google HTTPS allowlist\nAfter=netfilter-persistent.service\nBefore=nginx.service\n\n[Service]\nType=oneshot\nExecStart=/usr/bin/python3 '+str(SCRIPT)+' --cached\nRemainAfterExit=yes\n\n[Install]\nWantedBy=multi-user.target\n')
        run(['systemctl','daemon-reload'])
        run(['systemctl','enable','linkbase-gas-https.service'])
    run(['iptables','-w','10','-C']+jump)
    print('GAS HTTPS ALLOWLIST READY: '+str(len(prefixes))+' Google IPv4 ranges; TCP 443 only.')
    print('Existing SSH, API authentication and other firewall rules retained.')
    print('Next run finishOracleSetup in GAS. No data reimport or JSON replacement required.')

if __name__ == '__main__':
    try:
        main()
    except Exception as e:
        print('STOPPED: '+str(e), file=sys.stderr)
        sys.exit(1)
