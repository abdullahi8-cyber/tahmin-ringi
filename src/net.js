// Ağ: herkese açık birkaç MQTT aracısına aynı anda bağlanır, mesajı hepsine yollar.
// Mesajlar hep "tam durum" taşır; kaybolan ya da iki kez gelen mesaj sorun çıkarmaz.
const BROKERS = window.TR_BROKERS || ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
const Net = {
  cs: [], base: '',
  open(code, onMsg, onStatus) {
    this.close();
    this.base = 'tahminringi/v1/' + code + '/';
    this.cs = BROKERS.map(u => {
      const c = mqtt.connect(u, {clientId: 'tr_' + Math.random().toString(36).slice(2, 14), clean: true, keepalive: 25, connectTimeout: 9000, reconnectPeriod: 2500, queueQoSZero: false});
      c.on('connect', () => { c.subscribe(this.base + '+'); onStatus(); });
      c.on('close', onStatus);
      c.on('error', () => {});
      c.on('message', (t, buf) => {
        let m; try { m = JSON.parse(buf.toString()); } catch { return; }
        if (m && typeof m === 'object') onMsg(t.slice(this.base.length), m);
      });
      return c;
    });
  },
  send(ch, m) { const s = JSON.stringify(m); for (const c of this.cs) if (c.connected) c.publish(this.base + ch, s); },
  up() { return this.cs.filter(c => c.connected).length; },
  wake() { for (const c of this.cs) if (!c.connected && !c.reconnecting) try { c.reconnect(); } catch {} },
  close() { const old = this.cs; this.cs = []; old.forEach(c => c.end()); }
};
