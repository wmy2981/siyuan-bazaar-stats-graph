// 把 assets/icon.svg 渲染成插件图标：PNG，160x160，不超过 64KiB。
// 图标背景应为满版直角，禁止自带圆角和透明外边距（由思源集市统一裁切）。
//
// 体积上限 64KiB 是集市的硬性要求（超出即被拒绝）；160*160 只是 plugin-sample/README.md 给的
// 建议尺寸，上游不校验尺寸。集市只支持 PNG/JPEG/WebP/AVIF，不支持 SVG。
// 生成后按这两个数复核，越界直接失败，避免超标的图被塞进 package.zip 才发现。
//
// 先按 4 倍密度栅格化再缩放，边缘比直接栅格化到目标尺寸更锐利。
//
// 插件界面里用到的图标（顶栏、菜单、设置项等）不走这里：它们以内联 SVG 或思源内置图标的形式
// 写在源码里，不随插件包分发文件。
import sharp from "sharp";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const SIZE = 160;
const MAX_BYTES = 64 * 1024;

const assets = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "assets");
const source = path.join(assets, "icon.svg");
const target = path.join(assets, "icon.png");

if (!fs.existsSync(source)) {
    console.error(`Missing icon source: ${path.relative(path.join(assets, ".."), source)}`);
    process.exit(1);
}

// 先在内存中渲染并校验尺寸与体积，全部通过后再落盘，避免失败时破坏已有 icon.png
const buffer = await sharp(fs.readFileSync(source), {density: 384})
    .resize(SIZE, SIZE)
    .png({compressionLevel: 9})
    .toBuffer();

const {width, height} = await sharp(buffer).metadata();
if (width !== SIZE || height !== SIZE) {
    console.error(`assets/icon.png is ${width}x${height}, expected ${SIZE}x${SIZE}`);
    process.exit(1);
}

if (buffer.length > MAX_BYTES) {
    console.error(`assets/icon.png is ${buffer.length} bytes, over the marketplace limit of ${MAX_BYTES}`);
    process.exit(1);
}

fs.writeFileSync(target, buffer);
console.log(`assets/icon.png done: ${buffer.length} bytes (${SIZE}x${SIZE}, limit ${MAX_BYTES})`);
