# Security Practices

How Vet-Rate.org maintains security for the platform.

---

## Security Philosophy

We do not run a server that receives what you enter, which removes most server-side concerns. We still maintain security best practices for:

- The application code
- The static data files
- The hosting infrastructure
- Your browsing experience

---

## Application Security

### Code Quality

- **Code Review** - All changes reviewed before deployment
- **Dependency Management** - Regular updates to dependencies
- **Vulnerability Scanning** - Automated security scanning
- **Modern Frameworks** - Using React with security best practices

### No Backend Vulnerabilities

Since there's no backend server:

- ❌ No SQL injection risks
- ❌ No API vulnerabilities
- ❌ No authentication bypasses
- ❌ No session hijacking
- ❌ No server-side exploits

---

## Client-Side Security

### Content Security

- **HTTPS Only** - The site and the outside hosts it contacts use HTTPS
- **Content Security Policy** - Limits which hosts the page can load from and contact
- **Few Third-Party Scripts** - GoatCounter page-view counting loads only after you accept the Terms. Google's sign-in scripts load only when you use the Google Drive backup screen. The [Privacy Policy](../legal/privacy-policy.md) lists every outside host

### Browser Security

The application respects browser security:

- Same-origin policy
- LocalStorage isolation
- Requests that carry what you entered go to an outside host only when you turn on a feature that needs it

---

## Data Security

### Your Local Data

Recommendations for keeping your local data secure:

| Practice                 | Why                        |
| ------------------------ | -------------------------- |
| **Keep browser updated** | Security patches           |
| **Use device password**  | Physical access protection |
| **Use secure WiFi**      | Initial download security  |
| **Backup regularly**     | Data loss protection       |
| **Use personal device**  | Privacy from others        |

### Export File Security

When you export backups:

- File contains your personal data
- Store in secure location
- Consider encrypted storage
- Don't share the file

---

## Hosting Security

### Infrastructure

- **Hosting provider (Render)** - Serves the static files and keeps request logs
- **HTTPS certificates** - Valid, maintained certificates
- **Platform availability** - Provided by the hosting platform

### No Server Data

Even at the hosting level:

- No database of user data on our side
- What you enter is not stored on our servers
- Only static files served
- The host keeps request logs (client IP address, time, requested URL)

---

## Responsible Disclosure

### Found a Security Issue?

If you discover a security vulnerability:

1. **Don't disclose publicly** - Give us time to fix
2. **Report through Bug Squasher** - Or contact us directly
3. **Provide details** - Help us understand the issue
4. **We'll respond** - Acknowledge and address

### What We Consider Security Issues

- Code vulnerabilities
- Privacy leaks
- Data exposure risks
- Authentication/authorization issues

---

## What We Don't Consider Security Issues

Since we run no accounts or user-data server:

- "Account compromise" - No accounts
- "Unauthorized access to user data on your server" - No server-side user data

Data saved on your own device is a different matter, covered above and in the [Privacy Policy](../legal/privacy-policy.md).

---

## Your Security Responsibilities

### Device Security

| Practice             | Importance               |
| -------------------- | ------------------------ |
| **Lock your device** | Prevents physical access |
| **Keep OS updated**  | Patches vulnerabilities  |
| **Use antivirus**    | Prevents malware         |
| **Secure WiFi**      | Prevents network attacks |

### Browser Security

| Practice                            | Importance                |
| ----------------------------------- | ------------------------- |
| **Keep browser updated**            | Security patches          |
| **Be careful with extensions**      | Malicious extensions risk |
| **Don't disable security features** | Built-in protections      |

### Data Handling

| Practice                         | Importance            |
| -------------------------------- | --------------------- |
| **Backup regularly**             | Prevent data loss     |
| **Secure backup files**          | Protect exported data |
| **Clear data on shared devices** | Privacy from others   |

---

## Security FAQ

### Is my data encrypted?

LocalStorage data is stored in plain text in your browser. The security comes from:

- Physical device security
- Browser sandboxing
- Our servers never receiving it, unless you turn on an outside service

Consider device encryption for additional protection. Exports and downloads are not encrypted either. Only a backup you send to your own Google Drive, Dropbox or OneDrive is encrypted in your browser first.

### Can someone steal my data?

Only if they:

- Have physical access to your device
- Have remote access to your device
- Can see your screen

If you have not turned on an outside service, the app does not send what you entered anywhere. If you have, that service receives what the [Privacy Policy](../legal/privacy-policy.md) says it receives.

### What if the site is compromised?

If the static files were compromised:

- Malicious code could theoretically access localStorage
- HTTPS and integrity checks help prevent this
- Regular security reviews maintain safety

**Your existing backup files** would remain safe.
