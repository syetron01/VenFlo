# VenFlo — DigitalOcean Operations & Maintenance Guide

Reference guide for managing the **VenFlo FastAPI backend** on DigitalOcean (`sgp1`), keeping costs within budget, preventing data loss, and monitoring storage and memory.

---

## 1. Server Overview

| Item | Value |
|---|---|
| **Region** | Singapore (`sgp1`) |
| **Plan** | Basic Regular (`s-1vcpu-2gb`) — **1 vCPU, 2 GB RAM, 50 GB SSD, 2 TB Transfer** |
| **Cost** | **$12.00 / month** (~₱700/month) |
| **OS** | Ubuntu 24.04 (LTS) x64 |
| **Public IPv4** | `168.144.243.0` |
| **HTTPS / WSS Domain** | `https://venflo-api.duckdns.org` (DuckDNS → `168.144.243.0`) |
| **App Directory** | `/opt/venflo/backend` |
| **Systemd Service** | `venflo-api.service` (Uvicorn `--workers 1` on `127.0.0.1:8000` behind Nginx) |
| **Swap File** | `2 GB` at `/swapfile` |

---

## 2. Billing & Avoiding Surprise Charges

- **Flat Rate:** Your Droplet is billed at a flat **$12.00/month** ($0.018/hour). High CPU or RAM usage does not add extra fees.
- **Bandwidth:** **2 TB (2,000 GB) outbound transfer/month** is included; inbound traffic is free.
- **Power Off ≠ Free:** Powering off a Droplet **still bills $12/month** because the SSD and IPv4 remain reserved. Only **Destroy** stops billing.
- **Billing Alert (Recommended):**
  1. Open **DigitalOcean Control Panel → Billing → Billing Alerts**.
  2. Set an email alert at **$13** or **$15** so you are notified immediately if anything ever exceeds $12/month.

---

## 3. Storage (50 GB SSD) & Memory (2 GB RAM + 2 GB Swap)

### What Uses Disk Space
- **Base OS + Python `.venv` + `2 GB` swap:** ~6–8 GB (leaving **40+ GB free**).
- **Growing App Data:**
  - `VENFLO_MEDIA_ROOT` / `media/` — uploaded venue capture & blueprint photos.
  - `backend/storage/` — generated PDF/CSV compliance reports and simulation payloads.

### Check Disk & Memory Anytime
```bash
df -h /      # Disk usage on 50 GB SSD
free -h      # 2 GB RAM + 2 GB Swap usage
```

### Safe Cleanup Commands
```bash
# Free pip download cache (~500 MB – 1 GB)
rm -rf /root/.cache/pip

# Cap systemd journal logs at 200 MB
journalctl --vacuum-size=200M
```

---

## 4. Backups & What Lives Only on the Droplet

- **Database is safe in Supabase:** Users, projects, layouts, and Fire Code rules are stored in Supabase PostgreSQL, not on the Droplet.
- **Files that live ONLY on the Droplet:**
  1. `/opt/venflo/backend/.env`
  2. `/opt/venflo/backend/firebase-service-account.json`
  3. Local uploads & generated reports in `media/` and `backend/storage/`
- **Keep an offline copy** of `.env` and `firebase-service-account.json` in a password manager or private encrypted folder (never commit them to GitHub).
- **Optional DigitalOcean Backups:**
  - Automated weekly Droplet backups cost **$2.40/month** (20% of $12 = **$14.40/mo** total, still under ₱1,000/month).
  - Or take a manual one-off **Snapshot** before major server changes ($0.06/GB/month).

---

## 5. SSL Certificate & Domain Renewal

- **Auto-Renewal:** Certbot's `certbot.timer` on Ubuntu automatically renews the Let's Encrypt SSL certificate for `venflo-api.duckdns.org` before it expires every 90 days.
- **Verify SSL Auto-Renewal (optional):**
  ```bash
  certbot renew --dry-run
  ```
- **Static IP:** `168.144.243.0` stays assigned to your Droplet unless you destroy it, so DuckDNS remains valid.

---

## 6. Essential Maintenance Commands

Run these via SSH (`ssh root@168.144.243.0`):

| Task | Command |
|---|---|
| Check backend status | `systemctl status venflo-api --no-pager` |
| Watch live backend logs | `journalctl -u venflo-api -f` |
| View last 50 log lines | `journalctl -u venflo-api -n 50 --no-pager` |
| Restart backend (after `.env` or code update) | `systemctl restart venflo-api` |
| Deploy latest `main` branch | `cd /opt/venflo && git pull origin main && chown -R www-data:www-data /opt/venflo/backend && systemctl restart venflo-api` |
| Install new Python deps (if `requirements.txt` changed) | `/opt/venflo/backend/.venv/bin/pip install -r /opt/venflo/backend/requirements.txt` |
| Test Nginx config & reload | `nginx -t && systemctl reload nginx` |
| Test public HTTPS health | `curl -s https://venflo-api.duckdns.org/health` |
