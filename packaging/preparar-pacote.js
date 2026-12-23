import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const bundleDir = path.resolve(__dirname, 'bundle');

console.log('========================================================');
console.log('  PREPARANDO PACOTE PARA O INSTALADOR INNO SETUP (.EXE)');
console.log('========================================================\n');

// 1. Executar build do projeto
console.log('[1/4] Compilando frontend e backend...');
execSync('npm run build', { cwd: rootDir, stdio: 'inherit' });

// 2. Limpar e recriar pasta bundle preservando node.exe
console.log('\n[2/4] Estruturando diretório do instalador (packaging/bundle)...');
const nodeExePath = path.join(bundleDir, 'node.exe');
let hasNodeExe = fs.existsSync(nodeExePath);
const tempNodeExe = path.join(rootDir, 'temp_node.exe');

if (hasNodeExe) {
  fs.copyFileSync(nodeExePath, tempNodeExe);
}

if (fs.existsSync(bundleDir)) {
  fs.rmSync(bundleDir, { recursive: true, force: true });
}
fs.mkdirSync(bundleDir, { recursive: true });
fs.mkdirSync(path.join(bundleDir, 'data'), { recursive: true });

if (fs.existsSync(tempNodeExe)) {
  fs.copyFileSync(tempNodeExe, path.join(bundleDir, 'node.exe'));
  fs.rmSync(tempNodeExe);
  console.log('[OK] node.exe preservado com sucesso no pacote.');
} else if (fs.existsSync(path.join(rootDir, 'node.exe'))) {
  fs.copyFileSync(path.join(rootDir, 'node.exe'), path.join(bundleDir, 'node.exe'));
  console.log('[OK] node.exe copiado da raiz para o pacote.');
}

// 3. Copiar dist para bundle/dist
console.log('[3/4] Copiando arquivos compilados...');
fs.cpSync(path.join(rootDir, 'dist'), path.join(bundleDir, 'dist'), { recursive: true });
if (fs.existsSync(path.join(bundleDir, 'dist', 'server.cjs'))) {
  fs.copyFileSync(
    path.join(bundleDir, 'dist', 'server.cjs'),
    path.join(bundleDir, 'dist', 'server.js')
  );
}

// 4. Copiar scripts bat e utilitários
fs.copyFileSync(
  path.join(__dirname, 'iniciar-servidor.bat'),
  path.join(bundleDir, 'iniciar-servidor.bat')
);
fs.copyFileSync(
  path.join(__dirname, 'parar-servidor.bat'),
  path.join(bundleDir, 'parar-servidor.bat')
);

// Copiar package.json básico
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf-8'));
fs.writeFileSync(
  path.join(bundleDir, 'package.json'),
  JSON.stringify(
    {
      name: pkg.name,
      version: pkg.version || '1.0.0',
      private: true,
      type: 'module',
      scripts: { start: 'node dist/server.cjs' }
    },
    null,
    2
  )
);

// Criar placeholder na pasta data
fs.writeFileSync(
  path.join(bundleDir, 'data', '.gitkeep'),
  ''
);

console.log('\n[4/4] Pacote preparado com sucesso!');
console.log('\nDiretório pronto: ' + bundleDir);
console.log('\n>> Próximo passo:');
console.log('1. Abra o Inno Setup no Windows.');
console.log('2. Abra o arquivo packaging/installer.iss.');
console.log('3. Clique em "Compile" (Ctrl + F9).');
console.log('4. O instalador único "Instalador_Gestao_Financeira_Setup.exe" será gerado na pasta packaging/output!\n');
