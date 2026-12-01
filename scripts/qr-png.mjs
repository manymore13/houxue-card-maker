/**
 * 把任意文本渲染成 PNG 二维码（零依赖）。
 *
 * 为什么不用现成库：技能包要求「Node 18+，不装依赖」，而 canvas / sharp 都要编译。
 * 这里只做两件事：用 scripts/qrcode.mjs 算模块矩阵，再用 node:zlib 拼一个 1 位灰度 PNG。
 *
 * 为什么是 PNG 而不是终端 ASCII：微信扫码对图案完整性很敏感，终端里字符宽高比、
 * 字体、换行都可能把码扫坏；存成图片用系统查看器打开，屏幕上看比终端大字稳得多。
 */
import { deflateSync } from 'node:zlib';
import qrcode from './qrcode.mjs';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let value = i;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[i] = value >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData), 0);
  return Buffer.concat([length, typeAndData, crc]);
}

/**
 * @param {string} text 要编码的内容（微信 Native 返回的 weixin:// 链接）
 * @param {{ scale?: number, margin?: number }} [options] scale=每模块像素，margin=静区模块数
 * @returns {Buffer} PNG 字节
 */
export function qrPng(text, options = {}) {
  const value = String(text || '').trim();
  if (!value) throw new Error('二维码内容为空');
  const scale = Math.max(2, Math.floor(Number(options.scale) || 8));
  // 微信要求四周留白，否则识别率明显下降；4 个模块是通用下限。
  const margin = Math.max(2, Math.floor(Number(options.margin) || 4));

  const qr = qrcode(0, 'M');
  qr.addData(value);
  qr.make();
  const count = qr.getModuleCount();
  const size = (count + margin * 2) * scale;

  // 每行 = 1 字节过滤类型(0) + size 个灰度字节；黑白二值就够了。
  const raw = Buffer.alloc((size + 1) * size, 0xff);
  for (let row = 0; row < size; row += 1) {
    raw[row * (size + 1)] = 0;
  }
  for (let moduleRow = 0; moduleRow < count; moduleRow += 1) {
    for (let moduleCol = 0; moduleCol < count; moduleCol += 1) {
      if (!qr.isDark(moduleRow, moduleCol)) continue;
      const startY = (moduleRow + margin) * scale;
      const startX = (moduleCol + margin) * scale;
      for (let y = startY; y < startY + scale; y += 1) {
        const offset = y * (size + 1) + 1;
        raw.fill(0x00, offset + startX, offset + startX + scale);
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 0;  // color type: grayscale
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
