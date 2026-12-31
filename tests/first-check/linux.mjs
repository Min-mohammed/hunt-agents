// The first check for a Linux server, in real containers: node tests/first-check/linux.mjs
// It needs Docker and the images below. GitHub's build doesn't run it. tests/cloud.mjs keeps the text that passed.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
const script = fs.readFileSync(import.meta.dirname + '/../../shell/linux-first-check.sh', 'utf8'), images = (process.env.IMAGES ?? 'ubuntu:24.04 almalinux:9').split(' ');
const run = (image, before, text = script, user = '') => {
  const p = spawnSync('docker', ['run', '--rm', '-i', '--network', 'none', ...(user ? ['--user', user] : []), '-e', 'BEFORE=' + before, image, 'bash', '-c', 'eval "$BEFORE"; unset BEFORE; cat > /dev/shm/s; look() { ls -lR /etc /opt /var/www /home 2>/dev/null; }; was=$(look); bash /dev/shm/s 2>&1; echo "exit $?"; [ "$was" = "$(look)" ] && echo unchanged; ls /tmp'], { input: text, encoding: 'utf8', timeout: 100000 });
  return p.stdout + p.stderr;
};
let bad = 0, n = 0;
const ok = (c, t, info) => { n++; if (!c) { bad++; console.log('  FAIL', t, '\n' + String(info ?? '').slice(0, 2500)); } else console.log('  ok  ', t); };
const part = (out, i) => out.split(`\n${i}. `)[1]?.split('\n\n')[0] ?? '';
const LOG = (agent, path = '/') => `echo '198.51.100.24 - - [30/Dec/2026:10:00:00 +0000] "GET ${path} HTTP/1.1" 404 12 "-" "${agent}"'`;
const old = 'touch -d "90 days ago" /etc/passwd $(find /etc -type f 2>/dev/null)';
for (const image of images) {
  console.log(image);
  const quiet = run(image, `${old}; mkdir -p /opt/cortex /var/www/html /var/log/nginx; touch /opt/cortex/vartex.txt /tmp/smartex.txt; ${LOG('Mozilla/5.0 Cortex/1.0', '/artex-paint')} > /var/log/nginx/access.log`);
  ok(/exit 0/.test(quiet) && !/FOUND/.test(quiet) && /That is no proof/.test(quiet) && /nothing/.test(part(quiet, 1)) && /nothing/.test(part(quiet, 2)), 'a quiet machine, also with words that only contain the letters, and an address with the name in it', quiet);
  ok(/unchanged/.test(quiet) && !/tmp\./.test(quiet.split('unchanged')[1]), 'nothing changes, and nothing stays behind', quiet);
  const hit = run(image, `${old}; mkdir -p /opt/artex /var/www/html/up /var/log/nginx /root/.ssh /var/spool/cron /etc/cron.d; touch /tmp/zz12.jsp /tmp/artx_99.sh /usr/local/bin/artex-exec-wrap /var/www/html/up/img.php; echo 'artex-i8831:x:1500:1500::/home/a:/bin/bash' >> /etc/passwd; echo key > /root/.ssh/authorized_keys; echo '* * * * * root /tmp/x' > /etc/cron.d/sync; mkfifo /dev/shm/p; (exec -a artex-worker bash -c 'read -t 30 x <> /dev/shm/p') & ${LOG('artex-auth-pentest')} > /var/log/nginx/access.log; (${LOG('Mozilla/5.0 ARTeX')}; ${LOG('norma/0.9')}) | gzip > /var/log/nginx/access.log.2.gz; echo '{"request":{"remote_ip":"203.0.113.5","headers":{"User-Agent":["artex/1.0"]}}}' > /var/log/nginx/json-access.log`), one = part(hit, 1);
  ok(['/opt/artex', '/tmp/artx_99.sh', 'artex-exec-wrap', 'artex-worker', 'artex-i8831', '/tmp/zz12.jsp'].every((x) => one.includes(x)), 'every known name is found: folder, files, account, program', hit);
  ok(/FOUND {2}4 requests/.test(part(hit, 2)) && /3 198\.51\.100\.24/.test(hit) && /203\.0\.113\.5/.test(hit), 'and the requests that gave the name, also in packed logs', part(hit, 2));
  ok(['/etc/cron.d/sync', '/root/.ssh/authorized_keys', '/var/www/html/up/img.php', '/etc/passwd'].every((x) => part(hit, 3).includes(x)), 'and what is new in the places for a way back', part(hit, 3));
  ok(/Don't delete it yet/.test(hit) && /exit 0/.test(hit), 'and it says what to do', hit);
  const knock = run(image, `${old}; mkdir -p /var/log/nginx; ${LOG('artex/1.0')} > /var/log/nginx/access.log`);
  ok(/doesn't mean that it came in/.test(knock), 'a knock alone isn’t called a break-in', knock);
  const guest = run(image, 'true', script, '1000');
  ok(/You aren't root/.test(guest) && /exit 0/.test(guest), 'without root it says that it sees less', guest);
}
console.log(bad ? `\n${bad} of ${n} FAILED` : `\nall ${n} passed`);
process.exit(bad ? 1 : 0);
