const fs = require('fs');
const path = 'C:\\Users\\HomePC\\AppData\\Local\\Temp\\opencode\\uploads\\f01b349a-3125-4fd4-a696-b63c8a4ff448\\image.png';

try {
    var buf = fs.readFileSync(path);
    console.log('File size: ' + buf.length + ' bytes');
    // PNG signature: 89 50 4E 47 0D 0A 1A 0A
    var pngSig = buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71;
    console.log('PNG format: ' + pngSig);
    if (buf.length >= 24) {
        var width = buf[16] | (buf[17] << 8) | (buf[18] << 16) | (buf[19] << 24);
        var height = buf[20] | (buf[21] << 8) | (buf[22] << 16) | (buf[23] << 24);
        console.log('Dimensions: ' + width + 'x' + height);
    }
    if (buf.length > 500000) {
        console.log('WARNING: Large image (' + (buf.length/1024).toFixed(1) + 'KB) - may need resizing for favicon use');
    }
} catch(e) {
    console.log('Error reading file: ' + e.message);
}