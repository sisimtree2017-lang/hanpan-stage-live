#!/usr/bin/env bash
# 위드아크 스마트 팀빌딩 LIVE: 리눅스 서버(NHN Cloud 등)에 한 번에 설치·업데이트
#   주소 없이(IP:포트):  curl -fsSL https://raw.githubusercontent.com/sisimtree2017-lang/hanpan-stage-live/main/deploy/nhn-install.sh | sudo bash
#   도메인 연결:          curl -fsSL .../nhn-install.sh | sudo DOMAIN=game.example.com bash
#   도메인이 없으면 IP로: sudo DOMAIN=133-186-132-183.sslip.io bash  (https 자동, 시험용은 HTTPS=0)
# 다시 실행하면 최신 버전으로 업데이트돼요. 방·점수는 그대로 남아요.
set -euo pipefail
REPO=${REPO:-https://github.com/sisimtree2017-lang/hanpan-stage-live.git}
APP=${APP_DIR:-/opt/withark-game}
DATA=${DATA_DIR:-/var/lib/withark-game}
PORT=${PORT:-3100}
DOMAIN=${DOMAIN:-}
EMAIL=${EMAIL:-}
SVC=withark-game
say() { printf '\n\033[1;35m▶ %s\033[0m\n' "$*"; }
[ "$(id -u)" = 0 ] || { echo "sudo 로 실행해 주세요"; exit 1; }

if command -v apt-get >/dev/null; then PM=apt; elif command -v dnf >/dev/null; then PM=dnf; elif command -v yum >/dev/null; then PM=yum; else echo "지원하지 않는 리눅스예요(Ubuntu·Debian·Rocky·CentOS 지원)"; exit 1; fi
pkg() { if [ $PM = apt ]; then DEBIAN_FRONTEND=noninteractive apt-get install -y -q "$@" >/dev/null; else $PM install -y -q "$@" >/dev/null; fi; }
[ $PM = apt ] && apt-get update -q >/dev/null

say "1/5 필요한 프로그램 확인"
command -v git >/dev/null || pkg git
command -v curl >/dev/null || pkg curl
NODE_OK=0; if command -v node >/dev/null; then v=$(node -p 'process.versions.node.split(".")[0]'); [ "$v" -ge 18 ] && NODE_OK=1; fi
if [ $NODE_OK = 0 ]; then
  say "Node.js 22 설치 (nodejs.org 공식 파일)"
  command -v xz >/dev/null || pkg xz-utils 2>/dev/null || pkg xz
  case "$(uname -m)" in x86_64) A=x64;; aarch64|arm64) A=arm64;; *) echo "지원하지 않는 CPU: $(uname -m)"; exit 1;; esac
  B=https://nodejs.org/dist/latest-v22.x; SUMS=$(curl -fsSL $B/SHASUMS256.txt); F=$(echo "$SUMS" | awk -v a="linux-$A.tar.xz" '$2 ~ a"$" {print $2; exit}')
  [ -n "$F" ] || { echo "Node.js 파일을 찾지 못했어요"; exit 1; }
  T=$(mktemp -d); curl -fsSL "$B/$F" -o "$T/$F"
  (cd "$T" && echo "$SUMS" | grep " $F\$" | sha256sum -c --quiet -) || { echo "Node.js 파일 검증 실패"; exit 1; }
  tar -xJf "$T/$F" -C /usr/local --strip-components=1 --exclude CHANGELOG.md --exclude LICENSE --exclude README.md; rm -rf "$T"; hash -r
fi
echo "Node $(node -v)"

say "2/5 프로그램 내려받기 → $APP"
if [ -d "$APP/.git" ]; then git -C "$APP" fetch -q origin main && git -C "$APP" reset -q --hard origin/main; else git clone -q "$REPO" "$APP"; fi
cd "$APP" && npm ci --omit=dev --no-audit --no-fund --loglevel=error
mkdir -p "$DATA"
id -u withark >/dev/null 2>&1 || useradd -r -s /usr/sbin/nologin -d "$APP" withark 2>/dev/null || useradd -r -s /sbin/nologin -d "$APP" withark
chown -R withark: "$APP" "$DATA"

say "3/5 자동 실행 등록 (서버 재부팅·오류 시 자동 재시작)"
ENVF=/etc/default/$SVC
[ -f $ENVF ] || touch $ENVF   # ANTHROPIC_API_KEY=... 를 여기에 넣으면 AI 문제 생성이 켜져요
if command -v systemctl >/dev/null && [ -d /run/systemd/system ]; then
  cat > /etc/systemd/system/$SVC.service <<UNIT
[Unit]
Description=Withark Smart Teambuilding LIVE
After=network.target
[Service]
User=withark
WorkingDirectory=$APP
Environment=NODE_ENV=production PORT=$PORT DATA_DIR=$DATA
EnvironmentFile=-$ENVF
ExecStart=$(command -v node) server.js
Restart=always
RestartSec=2
LimitNOFILE=65535
[Install]
WantedBy=multi-user.target
UNIT
  systemctl daemon-reload; systemctl enable -q $SVC; systemctl restart $SVC
else # systemd 없는 환경(컨테이너 등)
  pkill -f "node $APP/server.js" 2>/dev/null || true
  set -a; . $ENVF; set +a
  cd "$APP"; PORT=$PORT DATA_DIR=$DATA nohup node "$APP/server.js" > "$DATA/server.log" 2>&1 < /dev/null &
  cd /
fi
for i in $(seq 1 20); do curl -fs "http://127.0.0.1:$PORT/health" >/dev/null && break; sleep 1; done
curl -fs "http://127.0.0.1:$PORT/health" >/dev/null || { echo "서버가 켜지지 않았어요. journalctl -u $SVC -n 50 으로 확인해 주세요"; exit 1; }
echo "서버 켜짐 (포트 $PORT)"

say "4/5 웹 주소 연결"
URL=""
if [ -n "$DOMAIN" ]; then
  command -v nginx >/dev/null || pkg nginx
  CONF=/etc/nginx/conf.d/$SVC.conf
  cat > $CONF <<NG
map \$http_upgrade \$wa_conn { default upgrade; '' close; }
server {
  listen 80;
  server_name $DOMAIN;
  location / {
    proxy_pass http://127.0.0.1:$PORT;
    proxy_http_version 1.1;
    proxy_set_header Upgrade \$http_upgrade;
    proxy_set_header Connection \$wa_conn;
    proxy_set_header Host \$host;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_read_timeout 3600s;
  }
}
NG
  # IPv6가 꺼진 서버에서는 기본 사이트의 [::]:80 때문에 nginx가 안 켜짐 → 그 줄만 끔
  NT=$(nginx -t 2>&1 || true)
  if echo "$NT" | grep -q "Address family"; then
    sed -i 's/^\(\s*listen \[::\]\)/#\1/' /etc/nginx/sites-enabled/* 2>/dev/null || true
  fi
  nginx -t -q 2>/dev/null || { echo "nginx 설정 오류:"; nginx -t; exit 1; }
  { systemctl enable -q nginx 2>/dev/null || true; systemctl reload nginx 2>/dev/null || systemctl restart nginx 2>/dev/null || nginx -s reload 2>/dev/null || nginx; }
  URL="http://$DOMAIN"
  if [ "${HTTPS:-1}" != 0 ]; then # 도메인이 있으면 무료 https 인증서(Let's Encrypt)도 자동으로
    command -v certbot >/dev/null || pkg certbot python3-certbot-nginx || true
    if [ -n "$EMAIL" ]; then CM=(-m "$EMAIL"); else CM=(--register-unsafely-without-email); fi
    certbot --nginx -n --agree-tos "${CM[@]}" -d "$DOMAIN" --redirect && URL="https://$DOMAIN" || echo "https 인증서는 못 받았어요(도메인이 이 서버를 가리키는지 확인). http로는 쓸 수 있어요."
  fi
else
  IP=$(curl -fs --max-time 5 https://api.ipify.org || hostname -I | awk '{print $1}')
  URL="http://$IP:$PORT"
fi
# 서버 안 방화벽이 켜져 있으면 열기
if command -v firewall-cmd >/dev/null && firewall-cmd --state >/dev/null 2>&1; then firewall-cmd -q --permanent --add-service=http --add-service=https --add-port=$PORT/tcp; firewall-cmd -q --reload; fi
if command -v ufw >/dev/null && ufw status | grep -q active; then ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; ufw allow $PORT/tcp >/dev/null; fi

say "5/5 완료"
echo "진행자(큰 화면):  $URL/host"
echo "참가자:           진행 화면의 QR (또는 $URL)"
[ -z "$DOMAIN" ] && echo "※ NHN 콘솔 > 보안 그룹에서 TCP $PORT 포트를 열어 주세요."
[ -n "$DOMAIN" ] && echo "※ NHN 콘솔 > 보안 그룹에서 TCP 80, 443 포트를 열어 주세요."
echo "업데이트: 같은 명령을 다시 실행 · 상태: systemctl status $SVC · 기록: journalctl -u $SVC -f"
