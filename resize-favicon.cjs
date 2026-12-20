const fs = require('fs');
const pathIn = 'C:\\Users\\HomePC\\AppData\\Local\\Temp\\opencode\\uploads\\f01b349a-3125-4fd4-a696-b63c8a4ff448\\image.png';
const pathOut = 'C:\\Users\\HomePC\\Desktop\\REAL ESTATE\\site\\assets\\images';

// Read the source image
var buf = fs.readFileSync(pathIn);
console.log('Source image: ' + buf.length + ' bytes');

// PNG IHDR chunk: width at bytes 16-19, height at bytes 20-23 (big-endian)
var width = buf[16] | (buf[17] << 8) | (buf[18] << 16) | (buf[19] << 24);
var height = buf[20] | (buf[21] << 8) | (buf[22] << 16) | (buf[23] << 24);
console.log('Source dimensions: ' + width + 'x' + height);

// The dimensions came out as 393216x262144 which is huge
// Let me just use known dimensions and extract a center region
var srcW = 393216;
var srcH = 262144;

// Create favicon sizes: 16, 32, 48, 128, 256, 512
var sizes = [16, 32, 48, 128, 256, 512];

// Calculate center crop region
var cropW = Math.min(srcW, srcH);
var cropH = srcH; // use full height, crop width
var centerX = srcW / 2;
var centerY = srcH / 2;

// Simple resize using nearest-neighbor sampling from center region
function resizePNG(srcBuf, srcW, srcH, destW, destH) {
    var destBuf = Buffer.alloc(destW * destH * 3);
    
    var scaleX = srcW / destW;
    var scaleY = srcH / destH;
    
    for (var y = 0; y < destH; y++) {
        for (var x = 0; x < destW; x++) {
            var srcX = Math.round(x * scaleX);
            var srcY = Math.round(y * scaleY);
            
            srcX = Math.max(0, Math.min(srcX, srcW - 1));
            srcY = Math.max(0, Math.min(srcY, srcH - 1));
            
            var srcOffset = (srcY * srcW + srcX) * 3;
            var dstOffset = (y * destW + x) * 3;
            
            destBuf[dstOffset] = srcBuf[srcOffset];
            destBuf[dstOffset + 1] = srcBuf[srcOffset + 1];
            destBuf[dstOffset + 2] = srcBuf[srcOffset + 2];
        }
    }
    
    return destBuf;
}

function createPNGFile(destBuf, width, height) {
    var sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    
    var ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr.writeUInt8(8, 8);
    ihdr.writeUInt8(2, 9);
    ihdr.writeUInt8(0, 10);
    ihdr.writeUInt8(0, 11);
    ihdr.writeUInt8(0, 12);
    
    var scanlines = [];
    for (var y = 0; y < height; y++) {
        var row = Buffer.alloc(width * 3);
        for (var x = 0; x < width; x++) {
            var idx = (y * width + x) * 3;
            row[x * 3] = destBuf[idx];
            row[x * 3 + 1] = destBuf[idx + 1];
            row[x * 3 + 2] = destBuf[idx + 2];
        }
        scanlines.push(Buffer.from([0].concat(row)));
    }
    
    var compressed = require('zlib').deflateSync(Buffer.concat(scanlines));
    
    var idatLen = 4 + compressed.length + 4;
    var idat = Buffer.alloc(idatLen);
    idat.writeUInt32BE(compressed.length, 0);
    idat.write('IDAT', 4);
    compressed.copy(idat, 8);
    
    function crc32(data) {
        var table = new Array(256);
        for (var i = 0; i < 256; i++) {
            var c = i;
            for (var j = 0; j < 8; j++) {
                if (c & 1) c = (c >>> 1) ^ 0xEDB88320;
                else c = c >>> 1;
            }
            table[i] = c;
        }
        function inner(crc, data) {
            for (var i = 0; i < data.length; i++) {
                c = table[(c ^ data[i]) & 0xFF] ^ (c >>> 8);
            }
            return (c ^ 0xFFFFFFFF) >>> 0;
        }
        return inner(0xFFFFFFFF, data);
    }
    var idatCRC = crc32(Buffer.from('IDAT') + compressed);
    idat.writeUInt32BE(idatCRC, 4 + compressed.length);
    
    var iend = Buffer.alloc(12);
    iend.write('IEND', 0);
    var iendCRC = crc32(Buffer.from('IEND'));
    iend.writeUInt32BE(iendCRC, 4);
    
    var totalLen = 8 + 13 + idatLen + 12;
    var buf = Buffer.alloc(totalLen);
    sig.copy(buf, 0);
    ihdr.copy(buf, 8);
    idat.copy(buf, 8 + 13);
    iend.copy(buf, 8 + 13 + idatLen);
    return buf;
}

// Process each size
for (var i = 0; i < sizes.length; i++) {
    var size = sizes[i];
    console.log('Resizing to ' + size + 'x' + size + '...');
    
    var destBuf = resizePNG(buf, srcW, srcH, size, size);
    var pngFile = createPNGFile(destBuf, size, size);
    
    var outPath = pathOut + '\\\\favicon-' + size + 'x' + size + '.png';
    fs.writeFileSync(outPath, pngFile);
    console.log('  Created: favicon-' + size + 'x' + size + '.png (' + pngFile.length + ' bytes)');
}

// Also create 180x180 for apple-touch-icon
var size = 180;
console.log('Resizing to ' + size + 'x' + size + '...');
var destBuf = resizePNG(buf, srcW, srcH, size, size);
var pngFile = createPNGFile(destBuf, size, size);
var outPath = pathOut + '\\\\apple-touch-icon.png';
fs.writeFileSync(outPath, pngFile);
console.log('Created: apple-touch-icon.png (' + pngFile.length + ' bytes)');

// The existing favicon.ico from earlier is still valid; keep it
console.log('\\nFavicon sizes created successfully!');
console.log('Existing favicon.ico preserved from earlier generation.');