#!/usr/bin/env bash
# One-time provisioning for a CourseForge host (Ubuntu 24.04 cloud image).
# Usage (as the cloud-init user, with sudo): bash provision-vm.sh
set -euo pipefail
sudo apt-get update -qq
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ca-certificates curl git qemu-guest-agent ufw unattended-upgrades >/dev/null
sudo systemctl enable --now qemu-guest-agent

# Docker Engine + Compose plugin from Docker's apt repo.
if ! command -v docker >/dev/null; then
  sudo install -m 0755 -d /etc/apt/keyrings
  sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" |
    sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
  sudo apt-get update -qq
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin >/dev/null
fi
sudo usermod -aG docker "$USER"

# Firewall: SSH from the LAN, app port only from the LAN (the Cloudflare tunnel connects from 10.0.1.165).
sudo ufw --force reset >/dev/null
sudo ufw default deny incoming >/dev/null
sudo ufw allow from 10.0.1.0/24 to any port 22 proto tcp >/dev/null
sudo ufw allow from 10.0.1.0/24 to any port 80 proto tcp >/dev/null
sudo ufw --force enable >/dev/null
sudo dpkg-reconfigure -f noninteractive unattended-upgrades
echo "provisioned: $(hostname) docker $(docker --version | cut -d' ' -f3)"
