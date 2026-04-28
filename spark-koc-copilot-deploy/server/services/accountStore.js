import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(__dirname, '..', 'data');
const dataFile = path.join(dataDir, 'accounts.json');

const emptyStore = {
  accounts: {}
};

function normalizePhone(phone) {
  return String(phone || '').replace(/\D/g, '');
}

function maskPhone(phone) {
  const clean = normalizePhone(phone);
  if (clean.length < 7) return clean;
  return `${clean.slice(0, 3)}****${clean.slice(-4)}`;
}

function createDefaultAccount(phone) {
  const clean = normalizePhone(phone);
  return {
    id: `phone_${clean}`,
    name: `KOC ${clean.slice(-4)}`,
    phone: maskPhone(clean),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    data: {
      strategyHistory: []
    }
  };
}

async function readStore() {
  try {
    const raw = await readFile(dataFile, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      ...emptyStore,
      ...parsed,
      accounts: parsed.accounts && typeof parsed.accounts === 'object' ? parsed.accounts : {}
    };
  } catch {
    return { ...emptyStore, accounts: {} };
  }
}

async function writeStore(store) {
  await mkdir(dataDir, { recursive: true });
  await writeFile(dataFile, `${JSON.stringify(store, null, 2)}\n`, 'utf8');
}

export async function loginOrCreateAccount(phone) {
  const clean = normalizePhone(phone);
  if (!/^1\d{10}$/.test(clean)) {
    throw new Error('请输入正确的 11 位手机号。');
  }

  const store = await readStore();
  const accountId = `phone_${clean}`;
  const account = store.accounts[accountId] || createDefaultAccount(clean);

  account.lastLoginAt = new Date().toISOString();
  account.updatedAt = new Date().toISOString();
  store.accounts[accountId] = account;
  await writeStore(store);

  return account;
}

export async function getAccountData(accountId) {
  const store = await readStore();
  const account = store.accounts[String(accountId || '')];
  if (!account) return null;
  return account;
}

export async function saveAccountData(accountId, data) {
  const store = await readStore();
  const id = String(accountId || '');
  const account = store.accounts[id];
  if (!account) {
    throw new Error('账号不存在，请重新登录。');
  }

  account.data = data && typeof data === 'object' ? data : {};
  account.updatedAt = new Date().toISOString();
  store.accounts[id] = account;
  await writeStore(store);

  return account;
}
