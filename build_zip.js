const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'manifest.json'), 'utf8'));
const version = manifest.version;
const zipFileName = `amazon-better-order-sort-v${version}.zip`;

console.log(`Packaging Chrome Web Store release artifact: ${zipFileName}...`);

try {
  // Remove existing zip if present
  const zipPath = path.join(__dirname, zipFileName);
  if (fs.existsSync(zipPath)) {
    fs.unlinkSync(zipPath);
  }

  // Create clean zip package containing runtime extension assets
  const zipCmd = `zip -r ${zipFileName} manifest.json content.js styles.css icons/*.png`;
  execSync(zipCmd, { cwd: __dirname, stdio: 'inherit' });

  console.log(`\nSuccessfully built Chrome Web Store package: ${zipFileName}`);
} catch (err) {
  console.error('Error creating release ZIP package:', err);
  process.exit(1);
}
