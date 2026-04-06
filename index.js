const fs = require('fs').promises;
const fsStream = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const zlib = require('zlib');
const readline = require('readline');
const { pipeline } = require('stream/promises');

// ---------- 1. Разбор аргументов ----------
const args = process.argv.slice(2);
let username = 'User';
for (const arg of args) {
  if (arg.startsWith('--username=')) {
    username = arg.split('=')[1];
    break;
  }
}
console.log(`Welcome to the File Manager, ${username}!`);

// ---------- 2. Текущая рабочая директория (старт – домашняя) ----------
let currentDir = os.homedir();
console.log(`You are currently in ${currentDir}`);

// ---------- 3. Вспомогательные функции ----------
// Проверка, что путь не выходит выше корня
function isInsideRoot(targetPath) {
  const root = path.parse(currentDir).root;
  const resolved = path.resolve(currentDir, targetPath);
  return resolved.startsWith(root);
}

// ---------- 4. Команды ----------
async function up() {
  const parent = path.dirname(currentDir);
  const root = path.parse(currentDir).root;
  if (parent !== currentDir) {
    currentDir = parent;
  }
  console.log(`You are currently in ${currentDir}`);
}

async function cd(targetPath) {
  if (!targetPath) {
    console.log('Invalid input');
    return;
  }
  const newPath = path.resolve(currentDir, targetPath);
  if (!isInsideRoot(targetPath)) {
    console.log('Invalid input'); // нельзя выше корня
    return;
  }
  try {
    const stat = await fs.stat(newPath);
    if (stat.isDirectory()) {
      currentDir = newPath;
    } else {
      console.log('Operation failed');
    }
  } catch {
    console.log('Operation failed');
  }
  console.log(`You are currently in ${currentDir}`);
}

async function ls() {
  try {
    const entries = await fs.readdir(currentDir, { withFileTypes: true });
    const items = [];
    for (const entry of entries) {
      items.push({
        Name: entry.name,
        Type: entry.isDirectory() ? 'directory' : 'file'
      });
    }
    items.sort((a, b) => {
      if (a.Type === b.Type) return a.Name.localeCompare(b.Name);
      return a.Type === 'directory' ? -1 : 1;
    });
    console.table(items);
  } catch {
    console.log('Operation failed');
  }
}

async function cat(filePath) {
  if (!filePath) {
    console.log('Invalid input');
    return;
  }
  const full = path.resolve(currentDir, filePath);
  try {
    const readStream = fsStream.createReadStream(full, 'utf8');
    await pipeline(readStream, process.stdout);
    console.log(); // красивая новая строка
  } catch {
    console.log('Operation failed');
  }
}

async function add(fileName) {
  if (!fileName) {
    console.log('Invalid input');
    return;
  }
  const full = path.join(currentDir, fileName);
  try {
    await fs.writeFile(full, '');
  } catch {
    console.log('Operation failed');
  }
}

async function rn(oldPath, newName) {
  if (!oldPath || !newName) {
    console.log('Invalid input');
    return;
  }
  const fullOld = path.resolve(currentDir, oldPath);
  const fullNew = path.join(path.dirname(fullOld), newName);
  try {
    await fs.rename(fullOld, fullNew);
  } catch {
    console.log('Operation failed');
  }
}

async function cp(src, destDir) {
  if (!src || !destDir) {
    console.log('Invalid input');
    return;
  }
  const srcFull = path.resolve(currentDir, src);
  const destFolder = path.resolve(currentDir, destDir);
  const fileName = path.basename(srcFull);
  const destFull = path.join(destFolder, fileName);
  try {
    const srcStat = await fs.stat(srcFull);
    if (!srcStat.isFile()) throw new Error();
    const destStat = await fs.stat(destFolder);
    if (!destStat.isDirectory()) throw new Error();
    const readStream = fsStream.createReadStream(srcFull);
    const writeStream = fsStream.createWriteStream(destFull);
    await pipeline(readStream, writeStream);
  } catch {
    console.log('Operation failed');
  }
}

async function mv(src, destDir) {
  if (!src || !destDir) {
    console.log('Invalid input');
    return;
  }
  const srcFull = path.resolve(currentDir, src);
  const destFolder = path.resolve(currentDir, destDir);
  const fileName = path.basename(srcFull);
  const destFull = path.join(destFolder, fileName);
  try {
    // Копируем стримами
    const readStream = fsStream.createReadStream(srcFull);
    const writeStream = fsStream.createWriteStream(destFull);
    await pipeline(readStream, writeStream);
    // Удаляем исходник
    await fs.unlink(srcFull);
  } catch {
    console.log('Operation failed');
  }
}

async function rm(filePath) {
  if (!filePath) {
    console.log('Invalid input');
    return;
  }
  const full = path.resolve(currentDir, filePath);
  try {
    await fs.unlink(full);
  } catch {
    console.log('Operation failed');
  }
}

async function handleOsCommand(flag) {
  switch (flag) {
    case 'EOL':
      console.log(JSON.stringify(os.EOL));
      break;
    case 'cpus':
      const cpus = os.cpus();
      console.log(`Total CPUs: ${cpus.length}`);
      cpus.forEach((cpu, i) => {
        console.log(`${i+1}: ${cpu.model} -> ${(cpu.speed / 1000).toFixed(2)} GHz`);
      });
      break;
    case 'homedir':
      console.log(os.homedir());
      break;
    case 'username':
      console.log(os.userInfo().username);
      break;
    case 'architecture':
      console.log(os.arch());
      break;
    default:
      console.log('Invalid input');
  }
}

async function hash(filePath) {
  if (!filePath) {
    console.log('Invalid input');
    return;
  }
  const full = path.resolve(currentDir, filePath);
  const hash = crypto.createHash('sha256');
  const readStream = fsStream.createReadStream(full);
  readStream.on('data', chunk => hash.update(chunk));
  readStream.on('end', () => console.log(hash.digest('hex')));
  readStream.on('error', () => console.log('Operation failed'));
}

async function compress(src, dest) {
  if (!src || !dest) {
    console.log('Invalid input');
    return;
  }
  const srcFull = path.resolve(currentDir, src);
  const destFull = path.resolve(currentDir, dest);
  try {
    const readStream = fsStream.createReadStream(srcFull);
    const writeStream = fsStream.createWriteStream(destFull);
    const brotli = zlib.createBrotliCompress();
    await pipeline(readStream, brotli, writeStream);
  } catch {
    console.log('Operation failed');
  }
}

async function decompress(src, dest) {
  if (!src || !dest) {
    console.log('Invalid input');
    return;
  }
  const srcFull = path.resolve(currentDir, src);
  const destFull = path.resolve(currentDir, dest);
  try {
    const readStream = fsStream.createReadStream(srcFull);
    const writeStream = fsStream.createWriteStream(destFull);
    const brotli = zlib.createBrotliDecompress();
    await pipeline(readStream, brotli, writeStream);
  } catch {
    console.log('Operation failed');
  }
}

// ---------- 5. Диспетчер команд ----------
async function processCommand(input) {
  const trimmed = input.trim();
  if (trimmed === '') return;

  const parts = trimmed.split(' ');
  const command = parts[0];

  // Команда os с флагом
  if (command === 'os' && parts[1] && parts[1].startsWith('--')) {
    const flag = parts[1].slice(2);
    await handleOsCommand(flag);
    return;
  }

  const argsList = parts.slice(1);
  switch (command) {
    case 'up': await up(); break;
    case 'cd': await cd(argsList[0]); break;
    case 'ls': await ls(); break;
    case 'cat': await cat(argsList[0]); break;
    case 'add': await add(argsList[0]); break;
    case 'rn': await rn(argsList[0], argsList[1]); break;
    case 'cp': await cp(argsList[0], argsList[1]); break;
    case 'mv': await mv(argsList[0], argsList[1]); break;
    case 'rm': await rm(argsList[0]); break;
    case 'hash': await hash(argsList[0]); break;
    case 'compress': await compress(argsList[0], argsList[1]); break;
    case 'decompress': await decompress(argsList[0], argsList[1]); break;
    default:
      console.log('Invalid input');
  }
}

// ---------- 6. Интерфейс readline ----------
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
  prompt: '> '
});

rl.prompt();

rl.on('line', async (line) => {
  if (line.trim() === '.exit') {
    rl.close();
    return;
  }
  await processCommand(line);
  rl.prompt();
});

rl.on('close', () => {
  console.log(`Thank you for using File Manager, ${username}, goodbye!`);
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log(`\nThank you for using File Manager, ${username}, goodbye!`);
  process.exit(0);
});