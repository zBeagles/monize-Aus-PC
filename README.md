<p align="center">
  <img src="frontend/public/icons/monize-logo.svg" alt="Monize" width="128" height="128" />
</p>

# Monize Aus

> [!NOTE]
> **monize Aus** is an Australian version of Monize (https://github.com/kenlasko/monize) and credit to [kenlasko](https://github.com/kenlasko) for the original idea and code, and it runs on a Windows
> PC only: the app, its database and everything it needs are installed on
> one computer, with no Docker and no server. See
> [Install on a Windows PC](#install-on-a-windows-pc). Everything below the
> install instructions describes upstream Monize, of which Monize Aus is a fork.
> [!CAUTION] 
> As per the original version this project is 100% written by AI. I've done practically zero manual changes. I am not a programmer by trade, but have dabbled in various languages over the years. This gives me high-level awareness on coding practices, but **I AM NOT SKILLED IN THE LANGUAGES USED IN THIS PRODUCT**. This is a modification of the original branch which was intended to be on a self hosted website. I don't have the simiar experience in self hosting a website so I have modified this to be a standard windows exe file. I can't personally guarantee the security of this code. **YOU HAVE BEEN WARNED**. 
> I am currently doing this for my own finance tracking, however if you enjoy the product and would like to support me you can buy me a coffee here https://ko-fi.com/zbeagles.
<div align="center">
<table>
<tr>
<td align="center"><a href="docs/images/readme/dashboard.png"><img src="docs/images/readme/dashboard.png" width="400" alt="Dashboard"/></a></td>
<td align="center"><a href="docs/images/readme/transactions.png"><img src="docs/images/readme/transactions.png" width="400" alt="Transactions"/></a></td>
<td align="center"><a href="docs/images/readme/bills.png"><img src="docs/images/readme/bills.png" width="400" alt="Bills & Deposits"/></a></td>
<td align="center"><a href="docs/images/readme/investments.png"><img src="docs/images/readme/investments.png" width="400" alt="Investments"/></a></td>
</tr>
<tr>
<td align="center"><b>Dashboard</b></td>
<td align="center"><b>Transactions</b></td>
<td align="center"><b>Bills & Deposits</b></td>
<td align="center"><b>Investments</b></td>
</tr>
</table>
</div>

<p align="center">
  <img src="docs/images/readme/tour.gif" width="800" alt="A short tour: the dashboard, the transaction register, the calendar view and the investments page" />
</p>

## Install on a Windows PC

Download `Monize-Setup-<version>.exe` from the [latest release](https://github.com/zBeagles/monize-Aus-PC/releases/latest) and run it. You need Windows 10 or 11 (64-bit); nothing else has to be installed. See [Monize for Windows](website/docs/windows.md) for updates, backups and using it from your phone.

## Why This Exists?
The personal finance ecosystem is flooded with personal finance platforms but I kept on using [Microsoft Money](https://en.wikipedia.org/wiki/Microsoft_Money) due to limitations on planning functions and the dumbed down UI. MS Money and the original Monize did not have an information unique to Australian banking and super. I ahve also introduced what was formally a spreadsheet I was using to track FIRE so it can be automatically updated based on live finance inputs.

- **Privacy:** [PRIVACY.md](PRIVACY.md) lists every service Monize contacts,
  when, and what it sends.

## Project Structure (do not change or remove as used in the CI pipeline)

```
monize/
├── backend/                    # NestJS backend application
│   ├── src/
│   │   ├── auth/              # Authentication (Local, OIDC, 2FA, trusted devices, PAT)
│   │   ├── users/             # User management & preferences
│   │   ├── admin/             # Admin user management (roles, status, password and 2FA reset)
│   │   ├── accounts/          # Account management
│   │   ├── transactions/      # Transaction management
│   │   ├── categories/        # Category management (hierarchical)
│   │   ├── payees/            # Payee management
│   │   ├── currencies/        # Currency & exchange rates
│   │   ├── securities/        # Stock/security management & portfolio
│   │   ├── scheduled-transactions/   # Recurring payments
│   │   ├── budgets/           # Budget planner & tracking
│   │   ├── notifications/     # Email notifications (SMTP)
│   │   ├── net-worth/         # Net worth calculations
│   │   ├── built-in-reports/  # Server-side report aggregation
│   │   ├── reports/           # User-defined custom reports
│   │   ├── ai/                # AI assistant (providers, query engine, usage tracking)
│   │   ├── mcp/               # Model Context Protocol server
│   │   ├── tags/               # Transaction tags
│   │   ├── transaction-rules/ # Transaction rules (Tools > Rules)
│   │   ├── institutions/      # Financial institutions
│   │   ├── attachments/       # Transaction attachments (database, disk or S3)
│   │   ├── calendar/          # Calendar day notes
│   │   ├── backup/            # Backups, automatic and off-machine
│   │   ├── push/              # Browser push and UnifiedPush
│   │   ├── delegation/        # Shared access for delegates
│   │   ├── emergency-access/  # Emergency access for trusted contacts
│   │   ├── import/            # QIF, CSV, OFX/QFX, Microsoft Money (.mny) and KMyMoney (.kmy) file import
│   │   ├── database/          # Seeders, including the demo data (demo-seed-data/)
│   │   ├── health/            # Health check endpoints
│   │   └── main.ts            # Application entry point
│   └── Dockerfile
├── frontend/                   # Next.js frontend application
│   ├── src/
│   │   ├── app/               # Next.js App Router pages
│   │   ├── components/        # React components
│   │   ├── contexts/          # React contexts
│   │   ├── lib/               # API clients and utilities
│   │   ├── hooks/             # Custom React hooks
│   │   ├── store/             # Zustand state stores
│   │   └── types/             # TypeScript type definitions
│   └── Dockerfile
├── database/
│   ├── schema.sql             # Complete PostgreSQL schema
│   └── migrations/            # Incremental schema migrations
├── docs/                      # Contracts, guides, release notes and README images
├── e2e/                       # End-to-end tests, and the README screenshot capture (readme/)
├── helm/                      # Helm charts for Kubernetes
├── .env.example               # Environment variables template
└── README.md
```

## Compose stacks

Each Compose file is used with an explicit `-f`, because the repository has no default Compose file.

- `docker-compose.dev.yml`: development environment. Run `docker compose -f docker-compose.dev.yml up`.
- `docker-compose.e2e.yml`: self-contained stack for the Playwright tests. Run `docker compose -f docker-compose.e2e.yml up -d --wait`, then `npm test` in `e2e/`.
- `docker-compose.zap.yml`: overlay on the e2e stack that builds the production frontend for the OWASP ZAP baseline scan. Run `docker compose -f docker-compose.e2e.yml -f docker-compose.zap.yml up -d --wait`.

## License

AGPL-3.0 License - See LICENSE file for details.
