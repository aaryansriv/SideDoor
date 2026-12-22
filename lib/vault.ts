import { randomBytes, timingSafeEqual } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  readFileSync,
  writeFileSync,
  rmSync,
  renameSync,
  mkdirSync,
} from "node:fs";
import { join } from "node:path";
const folder = join(process.env.LOCALAPPDATA || ".", "SideDoor");
const file = join(folder, "openrouter.dpapi");
function protect(input: string, decrypt = false) {
  if (
    process.platform !== "win32" ||
    !process.env.LOCALAPPDATA ||
    process.env.VERCEL ||
    process.env.NODE_ENV !== "development"
  )
    throw Error("Local Windows only");
  const command =
    "$ErrorActionPreference='Stop'; $data=[Console]::In.ReadToEnd(); " +
    (decrypt
      ? "$secret=ConvertTo-SecureString -String $data; [Console]::Write([System.Net.NetworkCredential]::new('',$secret).Password)"
      : "$secret=ConvertTo-SecureString -String $data -AsPlainText -Force; [Console]::Write((ConvertFrom-SecureString -SecureString $secret))");
  return execFileSync(
    join(
      process.env.SystemRoot!,
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe",
    ),
    ["-NoProfile", "-NonInteractive", "-Command", command],
    {
      env: {
        NODE_ENV: process.env.NODE_ENV,
        SystemRoot: process.env.SystemRoot,
        USERPROFILE: process.env.USERPROFILE,
        PSModulePath: join(
          process.env.SystemRoot!,
          "System32",
          "WindowsPowerShell",
          "v1.0",
          "Modules",
        ),
      },
      input,
      encoding: "utf8",
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
      timeout: 10000,
    },
  ).trim();
}
export const vaultExists = () => existsSync(file);
export function getRouterKey(cipher?: string | null) {
  return protect(cipher ?? readFileSync(file, "utf8"), true);
}
export function sealKey(value: string) {
  const cipher = protect(value);
  if (!cipher || getRouterKey(cipher) !== value)
    throw Error("Cannot store key");
  return cipher;
}
const codeFile = join(folder, "agent-setup.txt");
export function issueSetup() {
  mkdirSync(folder, { recursive: true });
  if (!existsSync(codeFile))
    writeFileSync(codeFile, randomBytes(18).toString("hex"), { flag: "wx" });
}
export function validSetup(code: string) {
  if (!existsSync(codeFile)) return false;
  const expected = readFileSync(codeFile, "utf8").trim();
  return (
    expected.length === 36 &&
    /^[a-f0-9]{36}$/.test(code) &&
    timingSafeEqual(Buffer.from(expected), Buffer.from(code))
  );
}
export function finishSetup() {
  rmSync(codeFile, { force: true });
}
export function clearRouterKey() {
  rmSync(file, { force: true });
}
