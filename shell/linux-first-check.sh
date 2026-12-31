(
# This only reads. It changes nothing, and there is nothing to fill in
DAYS=30     # how far to look back for new files and in the logs of the web server

[ -n "${BASH_VERSION:-}" ] || { echo "STOPPED, nothing was changed. This needs bash. Type bash, press Enter, and paste it again." >&2; exit 1; }
set -uo pipefail
export LC_ALL=C
name='(^|[^a-z])(arte?x|antifox|scopeweaver)'
found=0; dir=$(mktemp -d); trap 'rm -rf "$dir"' EXIT
hit() { local n; n=$(grep -c . "$2" || true); [ "$n" -gt 0 ] || return 0; found=$((found + n)); echo "  FOUND  $1"; head -20 "$2" | cut -c1-200 | sed 's/^/         /'; [ "$n" -le 20 ] || echo "         and $((n - 20)) more"; }
have() { command -v "$1" > /dev/null 2>&1; }
for tool in find awk grep timeout; do have "$tool" || { echo "STOPPED. This machine has no $tool, so the answer would be wrong." >&2; exit 1; }; done
echo "Looking on $(uname -n), $DAYS days back, as $(id -un). $(date -u +%Y-%m-%dT%H:%M:%SZ)"
[ "$(id -u)" = 0 ] || echo "You aren't root, so this sees less. Better: type sudo -i, press Enter, and paste it again."

echo; echo "1. ARTEX BY NAME, ON THIS MACHINE"
ps -eo user,pid,args > "$dir/ps" 2>/dev/null || for p in /proc/[0-9]*; do echo "${p#/proc/}  $(tr '\0' ' ' < "$p/cmdline" 2>/dev/null)"; done > "$dir/ps" 2>/dev/null || true
grep -iE "$name" "$dir/ps" > "$dir/a" || true; hit "running programs" "$dir/a"
for tool in docker podman; do have "$tool" || continue; timeout 20 "$tool" ps -a --format '{{.Names}}  {{.Image}}  {{.Status}}' 2>/dev/null | grep -iE "$name" > "$dir/a" || true; hit "containers ($tool)" "$dir/a"; done
grep -iE "$name" /etc/passwd > "$dir/a" 2>/dev/null || true; hit "accounts on this machine" "$dir/a"
places=''; for p in /opt /usr/local /tmp /var/tmp /dev/shm /srv /home /root /var/www /etc/systemd/system /etc/cron.d /var/spool/cron; do [ ! -d "$p" ] || places="$places $p"; done
# shellcheck disable=SC2086
timeout 120 find $places -xdev -maxdepth 5 \( -iname '*artex*' -o -iname '*artx*' -o -iname '*scopeweaver*' -o -iname '*antifox*' \) -printf '%TY-%Tm-%Td %TH:%TM  %u  %p\n' > "$dir/f" 2>/dev/null || timeout 120 find $places -xdev -maxdepth 5 \( -iname '*artex*' -o -iname '*artx*' -o -iname '*scopeweaver*' -o -iname '*antifox*' \) > "$dir/f" 2>/dev/null || true
grep -iE '(^|[^a-z])(arte?x|antifox|scopeweaver)[^/]*$' "$dir/f" > "$dir/a" || true; hit "files and folders" "$dir/a"
# shellcheck disable=SC2086
timeout 60 find $places -xdev -maxdepth 3 -type f \( -name 'zz*.jsp' -o -name 'zz*.php' -o -name 'zz*.aspx' -o -name 'zz*.sh' -o -name 'zzorig*' \) > "$dir/a" 2>/dev/null || true; hit "scripts that start with zz, which ARTEX has used. Your own can too" "$dir/a"
[ "$found" -gt 0 ] || echo "  nothing"

echo; echo "2. DID IT KNOCK? Requests to a web server here that gave its name"
knocks=0; : > "$dir/w"
while IFS= read -r f; do
  case $f in *.gz) gzip -dc -- "$f" 2>/dev/null ;; *) cat -- "$f" 2>/dev/null ;; esac |
    awk -F '"' '{ n = tolower($0) } /^[{]/ { if (n ~ /agent.*[^a-z](arte?x|antifox|scopeweaver)|agent.*["](norma[/][0-9]|.*spa-api-recon)/) print; next } { for (i = 4; i <= NF; i++) if (tolower($i) ~ /(^|[^a-z])(arte?x|antifox|scopeweaver)|^norma[/][0-9]|spa-api-recon/) { print; next } }' >> "$dir/w"
done < <(find /var/log/nginx /var/log/apache2 /var/log/httpd /var/log/caddy /var/log/tomcat* /opt/tomcat*/logs -type f -name '*access*' -mtime "-$DAYS" 2>/dev/null)
knocks=$(grep -c . "$dir/w" || true)
if [ "$knocks" -gt 0 ]; then echo "  FOUND  $knocks requests, from these addresses:"; awk '/^[{]/ { print (match($0, /"(remote_ip|client_ip|remote_addr|clientip)": ?"[^"]+"/) ? substr($0, RSTART, RLENGTH) : "?"); next } { print $1 }' "$dir/w" | sort | uniq -c | sort -rn | head -10 | sed 's/^/       /'; echo "  the last one: $(tail -1 "$dir/w" | cut -c1-220)"; else echo "  nothing, or no web server keeps its log in the usual place"; fi

echo; echo "3. NEW IN $DAYS DAYS, WHERE AN ATTACKER LEAVES A WAY BACK. Do you know each one?"
{ find /etc/cron* /var/spool/cron /etc/systemd/system /etc/sudoers.d /etc/profile.d /etc/rc.local /etc/ld.so.preload /etc/passwd /etc/ssh/sshd_config /etc/ssh/sshd_config.d -type f -mtime "-$DAYS" 2>/dev/null
  find /root/.ssh /home/*/.ssh /var/www/.ssh -type f -name 'authorized_keys*' -mtime "-$DAYS" 2>/dev/null
  timeout 60 find /var/www /srv /usr/share/nginx/html /opt/tomcat* /var/lib/tomcat* -xdev -type f \( -name '*.php' -o -name '*.jsp' -o -name '*.jspx' -o -name '*.aspx' -o -name '*.cgi' \) -mtime "-$DAYS" 2>/dev/null; } | sort -u > "$dir/n"
if [ -s "$dir/n" ]; then head -40 "$dir/n" | while IFS= read -r f; do echo "  $(stat -c '%y' -- "$f" 2>/dev/null | cut -c1-16)  $(stat -c '%U' -- "$f" 2>/dev/null)  $f"; done; n=$(grep -c . "$dir/n"); [ "$n" -le 40 ] || echo "  and $((n - 40)) more"; else echo "  nothing"; fi

echo
if [ "$found" -gt 0 ]; then echo "Something here carries a known name of ARTEX. Don't delete it yet. Take the machine off the network, and go on with the page Remove ARTEX."
elif [ "$knocks" -gt 0 ]; then echo "It knocked on the web server. That alone doesn't mean that it came in. Read list 3, and look at what those addresses asked for."
else echo "Nothing here carries a known name of ARTEX. That is no proof: names are easy to change, and most of what it does leaves nothing on a machine. Read list 3."; fi
)
