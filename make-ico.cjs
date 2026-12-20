const fs = require('fs');
const path = 'C:\\Users\\HomePC\\Desktop\\REAL ESTATE\\site\\assets\\images';

// ICO header (6 bytes): reserved(2) + type(2) + count(2)
var h = Buffer.alloc(6);
h.writeUInt16LE(0, 0);  // reserved
h.writeUInt16LE(1, 2);  // type = 1 (.ico)
h.writeUInt16LE(1, 4);  // count = 1

// Directory entry (16 bytes) for 16x16 32-bit
var d = Buffer.alloc(16);
d[0] = 16;   // width
d[1] = 16;   // height
d[2] = 0;    // color count
d[3] = 0;    // reserved
d[4] = 1;    // color planes low byte
d[5] = 0;    // color planes high byte
d[6] = 32;   // bits per pixel
// image data size: write as 2 separate bytes at 8 and 9
d[8] = 0x00; // 1024 = 0x0400, low byte
d[9] = 0x04; // 1024 = 0x0400, high byte
// offset from file start = 6 (header) + 16 (dir entry) = 22
d[10] = 22;  // offset low byte
d[11] = 0;   // offset high byte
d[12] = 0;   // padding
d[13] = 0;   // padding

// BITMAPINFOHEADER (40 bytes) for 32-bit
// Note: biSizeImage omitted (set to 0 = valid for top-down DIBs)
var b = Buffer.alloc(40);
b.writeUInt32LE(40, 0);       // biSize
b.writeInt32LE(16, 4);      // biWidth
b.writeInt32LE(16, 8);      // biHeight
b.writeUInt16LE(1, 12);     // biPlanes
b.writeUInt16LE(32, 14);    // biBitCount
b.writeUInt32LE(0, 18);     // biCompression = 0 (no compression)
// b.writeUInt32LE(1024, 22);  // biSizeImage - OMITTED (set to 0 for top-down)
// biXPelsPerMeter at bytes 24-27
b.writeInt32LE(0, 24);      // biXPelsPerMeter
b.writeInt32LE(0, 28);      // biYPelsPerMeter
b.writeUInt32LE(0, 32);     // biClrUsed
b.writeUInt32LE(0, 36);     // biClrImportant

// Pixel data: 16x16 32-bit BGRA (navy: B=0x17, G=0x3f, R=0x35, A=0xFF)
var p = Buffer.alloc(16*16*4);
for (var i = 0; i < p.length; i += 4) {
    p[i] = 0x17;     // B (blue)
    p[i+1] = 0x3f;   // G (green)
    p[i+2] = 0x35;   // R (red)
    p[i+3] = 0xFF;   // A (alpha)
}

// Combine: header(6) + dir(16) + bmi(40) + pixels(1024) = 1046
var fullICO = Buffer.alloc(6 + 16 + 40 + 1024);
h.copy(fullICO, 0);
d.copy(fullICO, 6);
b.copy(fullICO, 22);
p.copy(fullICO, 62);

fs.writeFileSync(path + '\\\\favicon.ico', fullICO);
console.log('Created: favicon.ico (' + fullICO.length + ' bytes)');