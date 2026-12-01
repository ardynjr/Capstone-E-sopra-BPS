const fs = require('fs');
const path = require('path');

const mode = process.argv[2]; // 'local' or 'server'

if (!mode || !['local', 'server'].includes(mode)) {
  console.log('Usage: node scripts/switch_env.js [local|server]');
  process.exit(1);
}

const rootDir = path.resolve(__dirname, '..');
const backendDir = path.join(rootDir, 'backend');

if (mode === 'local') {
  console.log('🔄 Beralih ke konfigurasi 100% LOKAL (Database: sop, API: http://localhost:8000/api)...');
  
  // Frontend
  fs.copyFileSync(path.join(rootDir, '.env.local'), path.join(rootDir, '.env'));
  fs.copyFileSync(path.join(rootDir, '.env.local'), path.join(rootDir, '.env.development'));
  fs.copyFileSync(path.join(rootDir, '.env.local'), path.join(rootDir, '.env.production'));
  
  // Backend
  fs.copyFileSync(path.join(backendDir, '.env.local'), path.join(backendDir, '.env'));

  console.log('✅ Berhasil diubah ke mode LOKAL!');
  console.log('   - Frontend API: http://localhost:8000/api');
  console.log('   - Backend DB: localhost / sop');
} else if (mode === 'server') {
  console.log('🔄 Mengembalikan konfigurasi ke SERVER (Database: Hostinger, API: backendsop...dpdns.org)...');
  
  // Frontend
  fs.copyFileSync(path.join(rootDir, '.env.server'), path.join(rootDir, '.env'));
  fs.copyFileSync(path.join(rootDir, '.env.server'), path.join(rootDir, '.env.development'));
  fs.copyFileSync(path.join(rootDir, '.env.server'), path.join(rootDir, '.env.production'));
  
  // Backend
  fs.copyFileSync(path.join(backendDir, '.env.server'), path.join(backendDir, '.env'));

  console.log('✅ Berhasil dikembalikan ke mode SERVER!');
  console.log('   - Frontend API: https://backendsop.serverbpsjosjis.dpdns.org/api');
  console.log('   - Backend DB: 153.92.15.58 / u301139053_sop_bps');
}
