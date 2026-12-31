# PSV Essen Kampfsport Homepage

This is the official website for the Kampfsport department of PSV Essen. Built with [Next.js](https://nextjs.org/) and deployed using [Ansible](https://www.ansible.com/) with rootless [Podman](https://podman.io/) containers.

## Features

- **Modern Stack**: Next.js 16 with TypeScript and Tailwind CSS 4
- **Rootless Deployment**: Containerized using Podman without privileged mode
- **Reverse Proxy**: Caddy handles SSL/TLS termination and HTTP/HTTPS redirects
- **Static Generation**: All content is pre-rendered for optimal performance
- **Responsive Design**: Mobile-first approach with Tailwind CSS

## Project Structure

```
├── ansible/                  # Ansible deployment configuration
│   ├── deploy.yml           # Main playbook
│   ├── inventory.ini        # Server inventory
│   ├── templates/           # Jinja2 templates for Caddy & Compose
│   └── vars/                # Deployment variables
├── public/                   # Static assets
│   └── images/              # Blog post and page images
├── src/
│   ├── app/                 # Next.js App Router
│   │   ├── aktuelles/       # Blog/news section
│   │   ├── datenschutz/     # Privacy policy
│   │   └── impressum/       # Legal notice
│   ├── components/
│   │   ├── layout/          # Navbar, Footer
│   │   ├── sections/        # Homepage sections
│   │   └── ui/              # Reusable UI components
│   └── content/             # Static content (blog posts, trainers, etc.)
├── ansible.cfg              # Ansible configuration
├── Dockerfile               # Multi-stage Docker/Podman build
├── next.config.ts           # Next.js configuration
└── package.json
```

## Development

### Prerequisites

- Node.js 22+
- npm or yarn

### Setup

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build

# Start production server (locally)
npm start
```

The development server will be available at [http://localhost:3000](http://localhost:3000).

## Deployment

The homepage is deployed using Ansible to a Linux VPS running Podman.

### Prerequisites

- A Linux server with Podman and Podman Compose installed
- SSH access with key-based authentication
- DNS configured to point to the server IP
- Docker Hub account with the `kampfsport-psvessen` image

### Running the Deployment

```bash
# Deploy to the server
ansible-playbook ansible/deploy.yml
```

Ansible will:
1. Install required packages (`ufw`, `podman`, `podman-compose`)
2. Configure the firewall (allow SSH, HTTP, HTTPS)
3. Set up unprivileged port access for rootless Podman
4. Enable lingering for the deployment user so the systemd *user* instance starts at boot
5. Create a shared Podman network
6. Deploy Caddy and the homepage containers
7. Install and enable the systemd user units that start both stacks on boot
8. Verify the deployment

### Automatic Restart on Boot

Rootless Podman has **no daemon**, so containers are only started by something that
starts them. `restart: unless-stopped` alone is *not* enough: it is only re-applied at
boot by the systemd *user* unit `podman-restart.service`, and that unit only runs if the
user's systemd instance is started at boot (i.e. when lingering is enabled). That is why
the website stayed down after the VPS was rebooted by the provider.

The playbook therefore configures:

1. **`loginctl enable-linger <user>`** – starts the systemd user instance of the
   deployment user at boot, without an interactive SSH login.
2. **Two systemd user units** enabled into `default.target`:
   - `~/.config/systemd/user/psvessen-homepage.service`
   - `~/.config/systemd/user/psvessen-caddy.service` (ordered after the homepage,
     so the reverse proxy is only started once the app is up)

Both are `Type=oneshot` + `RemainAfterExit=yes` wrappers around the existing compose
files: `podman compose -p … -f … up -d` on start, `podman compose -p … -f … down` on stop.

Each stack uses its **own compose project** (`psvessen-homepage`, `psvessen-caddy`).
This matters: `podman compose` (podman-compose) puts every project into a pod
(`pod_<project>`) and derives the project name from the directory name. With both
compose files living in the same directory, both stacks ended up in `pod_deploy`, and
starting one stack made podman-compose reconcile – i.e. try to remove – the other
stack's container. The volume names in `caddy-compose.yml` are pinned explicitly
(`deploy_caddy_data`, `deploy_caddy_config`) so Caddy keeps its ACME certificates when
the project is renamed.

Two boot-time traps are handled explicitly, both learned from real reboots:

- **Port 80 for rootless Podman.** `net.ipv4.ip_unprivileged_port_start=80` must live in
  `/etc/sysctl.d/` (`99-podman-unprivileged-ports.conf`). A value in `/etc/sysctl.conf` is
  **not** applied on this host – `systemd-sysctl` only reads `/etc/sysctl.d/*.conf` and the
  Debian compat symlink `/etc/sysctl.d/99-sysctl.conf` does not exist. Without it, Caddy
  fails on boot with
  `rootlessport cannot expose privileged port 80 … (currently 1024): bind: permission denied`
  and the site is unreachable. Check the effective config with
  `/usr/lib/systemd/systemd-sysctl --cat-config | grep unprivileged` and the runtime value
  with `/usr/sbin/sysctl net.ipv4.ip_unprivileged_port_start` (must be `80`).
- **`podman compose` returns 0 even if the container fails to start**, which would leave the
  unit in a misleading `active (exited)` while the site is down. Both units therefore run an
  `ExecStartPost` check (`podman inspect -f {{.State.Running}}`) and go to `failed` instead.

Verify it on the server:

```bash
# must print Linger=yes
loginctl show-user malte | grep Linger

# must print 80 (else Caddy cannot bind port 80)
/usr/sbin/sysctl net.ipv4.ip_unprivileged_port_start

# units must be active (exited) and enabled - nothing may be listed here:
systemctl --user list-units 'psvessen-*'
systemctl --user --failed
systemctl --user status psvessen-homepage.service psvessen-caddy.service
systemctl --user is-enabled psvessen-homepage.service psvessen-caddy.service

# containers + pods
podman ps && podman pod ls

# logs of the boot-time start
journalctl --user -u psvessen-homepage -u psvessen-caddy -b
```

> A real reboot is the only complete test. A quick sanity check that the units
> do their job end-to-end without rebooting:
>
> ```bash
> systemctl --user stop psvessen-caddy.service psvessen-homepage.service
> systemctl --user start psvessen-homepage.service psvessen-caddy.service
> podman ps
> ```

### Manual Server Commands

```bash
# Check container status
podman ps

# View Caddy logs
podman logs caddy

# View homepage logs
podman logs homepage

# Restart containers (preferred - keeps the boot behaviour of the systemd units)
systemctl --user restart psvessen-homepage.service
systemctl --user restart psvessen-caddy.service

# Same thing directly via Podman Compose (note the project name -p)
cd /home/malte/deploy
podman compose -p psvessen-homepage -f homepage-compose.yml up -d
podman compose -p psvessen-caddy -f caddy-compose.yml up -d

# Stack state / boot logs of the systemd user units
systemctl --user status psvessen-homepage.service psvessen-caddy.service
journalctl --user -u psvessen-homepage -u psvessen-caddy -b
```

## Architecture

```
                    Internet
                        │
                        ▼
                  ┌─────────┐
                  │   UFW   │ ← Firewall (80, 443, 22 only)
                  └────┬────┘
                        │
                  ┌─────▼─────┐
                  │   Caddy   │ ← Reverse Proxy (rootless Podman)
                  │  :80/:443 │
                  └─────┬─────┘
                        │ internal network
                  ┌─────▼─────┐
                  │ Homepage  │ ← Next.js App (rootless Podman)
                  │  :3000    │ ← Not exposed to host
                  └───────────┘
```

### Key Security Features

- **Rootless Containers**: Both Caddy and the homepage run as unprivileged users
- **Strict Firewall**: Only ports 22, 80, and 443 are open
- **No Privileged Mode**: Containers do not use `privileged: true`
- **Network Isolation**: The homepage is only accessible via Caddy's internal network
- **Unprivileged Ports**: `net.ipv4.ip_unprivileged_port_start=80` allows rootless port binding

## CI/CD

Docker images are published to Docker Hub via GitHub Actions when a release tag is pushed:

```bash
git tag v1.0.0
git push origin v1.0.0
```

This triggers the [`.github/workflows/docker-publish.yml`](.github/workflows/docker-publish.yml) workflow which:
1. Builds the image using the root `Dockerfile`
2. Pushes `kampfsport-psvessen:latest` and `kampfsport-psvessen:v1.0.0` to Docker Hub

## License

This project is proprietary to PSV Essen Kampfsport.
