# Security Policy

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

Instead, email **meetdimpy@outlook.com** with:

- A description of the issue and potential impact
- Steps to reproduce or a minimal proof of concept
- Any suggested fix if you have one

We aim to acknowledge reports within 48 hours and coordinate a fix before public disclosure.

## Scope

In scope:

- Authentication, session cookies (`__Host-o`, `__Host-gs`, `__Host-join`), and sign-in confirmation flows
- Cross-site request forgery (`sameSite` checks) and content security policy bypasses
- XSS or HTML/script injection in card content, KaTeX math rendering, display names, or crew/community pages
- Account isolation across Durable Objects and D1 queries
- Sign-out and local browser storage/cache clearing

Out of scope:

- Self-hosted third-party instances not operated by Dimpy Labs
- Denial of service via high-volume volumetric traffic
