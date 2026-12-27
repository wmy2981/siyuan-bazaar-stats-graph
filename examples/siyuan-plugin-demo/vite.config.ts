/**
 * 思源插件标准 Vite 构建配置模板（Vite 8 + fflate 一体化打包）。
 *
 * 宿主以 CommonJS 加载包根目录下的 index.js，集市要求包根扁平的 package.zip：
 * - 开发（`vite build --watch --mode development`）：直接输出到仓库根目录（index.js / index.css / i18n/），
 *   方便挂接开发目录后在思源中重载插件生效；
 * - 生产（`vite build --mode production`）：清空并写入 dist/，按 plugin.json 补全静态文件与 i18n/，
 *   最后压成扁平的 package.zip。
 */
import {zipSync} from "fflate";
import fs from "node:fs";
import path from "node:path";
import {
    defineConfig,
    type Plugin,
} from "vite";

const root = import.meta.dirname;
const manifest = JSON.parse(fs.readFileSync(path.join(root, "plugin.json"), "utf8"));

/** 按 plugin.json 声明查找 assets/ 中的图标与预览图，声明但缺失时直接报错。 */
function imageAssets(): {source: string; name: string;}[] {
    return [
        ["icon", "icon.png"],
        ["preview", "preview.png"],
    ].flatMap(([field, defaultName]) => {
        const declared = manifest[field];
        const name = declared || (fs.existsSync(path.join(root, "assets", defaultName)) ? defaultName : "");
        if (!name) {
            return [];
        }
        const source = path.join(root, "assets", name);
        if (!fs.existsSync(source)) {
            throw new Error(`plugin.json declares ${field} as ${name}, but ${source} does not exist`);
        }
        return [{source, name}];
    });
}

/** 生产包内除构建产物与 i18n 外的静态文件。 */
function packageFiles(): {source: string; name: string;}[] {
    const readmes = [...new Set(Object.values(manifest.readme ?? {}) as string[])];
    const files: {source: string; name: string;}[] = [
        ...imageAssets(),
        ...readmes.map((name) => ({source: path.join(root, name), name})),
        {source: path.join(root, "LICENSE"), name: "LICENSE"},
        {source: path.join(root, "plugin.json"), name: "plugin.json"},
    ];
    for (const file of files) {
        if (!fs.existsSync(file.source)) {
            throw new Error(`Required package file is missing: ${path.relative(root, file.source)}`);
        }
    }
    return files;
}

/** 把目录内全部文件按相对路径写入扁平 zip（不含外层 dist/ 目录）。 */
function writePackageZip(source: string, target: string): void {
    const files: Record<string, Uint8Array> = {};
    const collect = (directory: string): void => {
        for (const entry of fs.readdirSync(directory, {withFileTypes: true})) {
            const full = path.join(directory, entry.name);
            if (entry.isDirectory()) {
                collect(full);
                continue;
            }
            files[path.relative(source, full).split(path.sep).join("/")] = fs.readFileSync(full);
        }
    };
    collect(source);
    fs.writeFileSync(target, zipSync(files, {level: 9}));
}

/** 校验压缩产物未静默移除 console 调用，避免线上排查时控制台失明。 */
function assertConsoleKept(bundle: string): void {
    if (!bundle.includes("console.")) {
        throw new Error(
            "the minified bundle has no console calls: the minifier dropped the logs, check the build config",
        );
    }
}

/** 同步 i18n、按需写入许可 banner、校验日志保留并在生产模式下打包 package.zip。 */
function buildArtifacts(options: {production: boolean; outDir: string; banner?: string;}): Plugin {
    const outDir = path.join(root, options.outDir);
    return {
        name: "siyuan-plugin:artifacts",
        apply: "build",
        generateBundle(_options, bundle) {
            if (!options.production || !options.banner) {
                return;
            }
            // 在 generateBundle 阶段粘贴 banner，避免被压缩阶段当普通注释删掉
            for (const chunk of Object.values(bundle)) {
                if (chunk.type === "chunk" && chunk.fileName === "index.js") {
                    chunk.code = `${options.banner}\n${chunk.code}`;
                }
            }
        },
        writeBundle() {
            const i18nSource = path.join(root, "src/i18n");
            const i18nTarget = path.join(outDir, "i18n");
            fs.rmSync(i18nTarget, {recursive: true, force: true});
            if (fs.existsSync(i18nSource)) {
                fs.cpSync(i18nSource, i18nTarget, {recursive: true});
            }
            const indexCss = path.join(outDir, "index.css");
            if (!fs.existsSync(indexCss)) {
                // 纯逻辑插件没有导入样式时补空文件，满足集市包根目录包含 index.css 的约定
                fs.writeFileSync(indexCss, "");
            }
            const indexJs = fs.readFileSync(path.join(outDir, "index.js"), "utf8");
            assertConsoleKept(indexJs);
            if (!options.production) {
                return;
            }
            for (const file of packageFiles()) {
                fs.copyFileSync(file.source, path.join(outDir, file.name));
            }
            writePackageZip(outDir, path.join(root, "package.zip"));
        },
    };
}

export default defineConfig(({mode}) => {
    const production = mode === "production";
    const outDir = production ? "dist" : ".";
    // 如需在生产产物顶部附带简短 SPDX 许可声明，可在此拼接字符串并传给 buildArtifacts
    const banner = "";

    return {
        publicDir: false,
        build: {
            outDir,
            // 开发模式输出到仓库根目录，严禁清空根目录
            emptyOutDir: production,
            copyPublicDir: false,
            // 默认 ES2022；若需兼容老旧移动端 WebView 可改为 "es2015"
            target: "es2022",
            sourcemap: production ? false : "inline",
            minify: production,
            lib: {
                entry: path.join(root, "src/index.ts"),
                // 宿主通过包装函数 + eval 以 CommonJS 方式加载 index.js
                formats: ["cjs"],
                fileName: () => "index.js",
                cssFileName: "index",
            },
            rolldownOptions: {
                // siyuan 由宿主运行时注入，npm 包仅含类型声明，必须保持 external
                external: ["siyuan"],
            },
        },
        plugins: [buildArtifacts({production, outDir, banner})],
    };
});
