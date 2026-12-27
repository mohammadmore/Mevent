import http from 'http';

/** A stand-in for the Zarinpal gateway: remembers payment requests and answers "verify" as told. */
export async function startZarinpal() {
  const gateway = {
    requests: [] as { authority: string; amount: number }[],
    verified: [] as { authority: string; amount: number }[],
    /** Called before each verify is answered; return false to refuse the payment, 'DOWN' for a server error, 'UNSURE' for an error that says nothing about the payment. */
    onVerify: async (_authority: string): Promise<boolean | 'DOWN' | 'UNSURE'> => true,
    refuseRequests: false,
    close: () => new Promise(resolve => server.close(resolve)),
  };
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    const send = (data: unknown) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(data)); };
    if (req.url?.endsWith('request.json')) {
      if (gateway.refuseRequests) return send({ data: [], errors: { message: 'refused' } });
      const authority = `A${String(gateway.requests.length + 1).padStart(35, '0')}`;
      gateway.requests.push({ authority, amount: body.amount });
      return send({ data: { code: 100, authority }, errors: [] });
    }
    if (req.url?.endsWith('verify.json')) {
      const ok = await gateway.onVerify(body.authority);
      if (ok === 'DOWN') { res.statusCode = 502; return res.end('<html>Bad gateway</html>'); }
      if (ok === 'UNSURE') return send({ data: [], errors: { code: -11, message: 'try later' } });
      const known = gateway.requests.find(r => r.authority === body.authority);
      if (!ok || known?.amount !== body.amount) return send({ data: [], errors: { code: -51, message: 'not paid' } });
      gateway.verified.push({ authority: body.authority, amount: body.amount });
      return send({ data: { code: 100, ref_id: 777 }, errors: [] });
    }
    send({});
  });
  await new Promise<void>(resolve => server.listen(Number(new URL(process.env.ZARINPAL_BASE_URL!).port), '127.0.0.1', resolve));
  return gateway;
}
