/**
 * 思源集市统计图表演示插件入口。
 * 通过结构化 JSON 数据 API 拉取包趋势与开发者数据，使用思源原生 UI 体系自行绘制图表与资料卡片。
 */
import "./index.scss";
import {Plugin} from "siyuan";
import {clearApiCache} from "./api";
import {logInfo, setDebugLogging} from "./logger";
import {createStatsPanel, type StatsPanelController} from "./panel";
import {createSettingsDialog, type SettingsDialogController} from "./setting-dialog";
import {cloneDefaultSettings, loadSettings} from "./settings";
import type {I18nDict, PluginSettings} from "./types";

const TOP_BAR_ID = "siyuan-bazaar-stats-demo-topbar";

export default class BazaarStatsDemoPlugin extends Plugin {
    private settings: PluginSettings = cloneDefaultSettings();
    private panelController: StatsPanelController | null = null;
    private settingsController: SettingsDialogController | null = null;

    private get dict(): I18nDict {
        return (this.i18n as I18nDict | null) ?? {};
    }

    async onload(): Promise<void> {
        this.settings = await loadSettings(this);
        setDebugLogging(this.settings.enableDebugLog);

        const i18n = this.dict;
        this.settingsController = createSettingsDialog({
            plugin: this,
            i18n,
            getSettings: () => this.settings,
            onSaved: (next) => {
                this.settings = next;
                setDebugLogging(next.enableDebugLog);
                this.panelController?.syncFromSettings(next);
            },
        });

        this.panelController = createStatsPanel({
            plugin: this,
            i18n,
            getSettings: () => this.settings,
            onSettingsSaved: (next) => {
                this.settings = next;
                setDebugLogging(next.enableDebugLog);
            },
            onOpenSettings: () => this.openSetting(),
        });

        // 顶栏按钮：左键打开统计弹窗，右键直达各视图与设置
        this.addTopBar({
            id: TOP_BAR_ID,
            icon: "iconGraph",
            title: i18n.topBarTitle || "Open Bazaar Stats Demo",
            position: "right",
            callback: () => {
                this.panelController?.open();
            },
            contextMenu: (menu) => {
                menu.addItem({
                    icon: "iconGraph",
                    label: i18n.menuOpenChart || "Package Trend Chart",
                    click: () => this.panelController?.open({view: "chart"}),
                });
                menu.addItem({
                    icon: "iconAccount",
                    label: i18n.menuOpenDeveloper || "Developer Profile Card",
                    click: () => this.panelController?.open({view: "developer"}),
                });
                menu.addSeparator();
                menu.addItem({
                    icon: "iconSettings",
                    label: i18n.menuOpenSettings || "Plugin Settings",
                    click: () => this.openSetting(),
                });
            },
        });

        // 注册快捷命令
        this.addCommand({
            langKey: "cmdOpenPanel",
            hotkey: "",
            callback: () => this.panelController?.open(),
        });
        this.addCommand({
            langKey: "cmdOpenChart",
            hotkey: "",
            callback: () => this.panelController?.open({view: "chart"}),
        });
        this.addCommand({
            langKey: "cmdOpenDeveloper",
            hotkey: "",
            callback: () => this.panelController?.open({view: "developer"}),
        });
        this.addCommand({
            langKey: "cmdOpenSettings",
            hotkey: "",
            callback: () => this.openSetting(),
        });

        logInfo("plugin loaded");
    }

    override openSetting(): void {
        this.settingsController?.open();
    }

    override async onDataChanged(): Promise<void> {
        const next = await loadSettings(this);
        this.settings = next;
        setDebugLogging(next.enableDebugLog);
        this.panelController?.syncFromSettings(next);
        logInfo("settings reloaded after external data change");
    }

    override onunload(): void {
        this.panelController?.close();
        this.panelController = null;
        this.settingsController?.close();
        this.settingsController = null;
        this.removeTopBar(TOP_BAR_ID);
        clearApiCache();
        logInfo("plugin unloaded");
    }

    override uninstall(): void {
        // 按思源插件规范：卸载时不删除 data/storage/petal/<plugin>/ 中的用户配置
        logInfo("plugin uninstalled");
    }
}
