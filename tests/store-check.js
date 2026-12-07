// Проверка хранилища в настоящем Electron: запись, чтение, шифрование на диске.
const { app } = require("electron");
const fs = require("fs");
const path = require("path");
app.setPath("userData", path.join(require("os").tmpdir(), "largo-finance-store-check"));
app.whenReady().then(() => {
  const store = require("../electron/store");
  store.save({ accounts: [{ id: "x", name: "Тест", balance: 123 }] });
  store.save({ accounts: [{ id: "x", name: "Тест", balance: 456 }] });
  const res = store.load();
  const raw = fs.readFileSync(path.join(app.getPath("userData"), "finance.dat"), "utf8");
  const ok = res.ok && res.data.accounts[0].balance === 456 && raw.startsWith("LFv1:") && !raw.includes("Тест");
  console.log(ok ? "STORE OK (encrypted)" : "STORE FAIL " + JSON.stringify(res) + raw.slice(0, 10));
  fs.rmSync(app.getPath("userData"), { recursive: true, force: true });
  app.exit(ok ? 0 : 1);
});
