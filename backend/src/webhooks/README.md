# Webhooks

Outbound signed delivery (BE-086) and subscription management (BE-085).

## Signature scheme

Header: `Quid-Signature: t=<unix_seconds>,v1=<hex>`

```
v1 = HMAC_SHA256(secret, `${t}.${rawBody}`)
```

Also sent: `Quid-Event-Id`, `Quid-Event-Type`.  
Timeout 10s, **redirects are not followed**. Retries: 1m, 5m, 30m, 2h, 12h (max 5 attempts).  
20 consecutive failures deactivate the subscription.

### Node verification

```js
const crypto = require('crypto');
function verify(secret, rawBody, header) {
  const parts = Object.fromEntries(header.split(',').map(p => p.split('=').map(s => s.trim())));
  const payload = `${parts.t}.${rawBody}`;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return expected === parts.v1;
}
```

### Python verification

```python
import hmac, hashlib
def verify(secret: str, raw_body: str, header: str) -> bool:
    parts = dict(p.split("=", 1) for p in header.split(","))
    payload = f"{parts['t']}.{raw_body}".encode()
    expected = hmac.new(secret.encode(), payload, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, parts["v1"])
```

Test vector used in `webhook-delivery.service.spec.ts`: secret `test_webhook_secret_value`, body `{"type":"mission.funded","id":"evt_1"}`, `t=1700000000`.
