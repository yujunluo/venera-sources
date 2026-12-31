/**
 * 東立電子書城 (ebook.tongli.com.tw / api.tongli.tw) Venera 漫画源
 * 版本: 1.0.0
 * 协议对齐 Keiyoushi Tongli.kt 并针对中文用户与版权区域特性深度增强：
 *   - 免注册免登录：自动通过内置 Firebase IdentityToolkit 匿名登录获取 Bearer Token（亦支持登录东立官网已购账号）
 *   - 正版超清原图：直出 1128×1600 正版高锐度原图（tongli-ebook-cdn.azureedge.net）
 *   - 智能简繁搜索与可读优先排序：支持简体关键词自动转繁体检索，优先排列免费可读连载（如《火凤燎原》、龙少年、星少女、TOUCH+ 等）
 *   - 区域限制清晰引导：遇到日本等受限代理节点触发 Code 3166 时输出明确中文切换指引
 */

// [WorkBuddy] 统一中文状态码与拦截原因格式化
function __wbHttpErr(resOrStatus, extraReason) {
    const isObj = resOrStatus && typeof resOrStatus === "object";
    const status = isObj ? Number(resOrStatus.status || 0) : Number(resOrStatus || 0);
    const body = isObj && typeof resOrStatus.body === "string" ? resOrStatus.body : "";
    const hdrs = (isObj && resOrStatus.headers) || {};
    const cfMitigated = String(hdrs["cf-mitigated"] || hdrs["CF-Mitigated"] || "").toLowerCase();
    const isCfChallenge = cfMitigated.indexOf("challenge") !== -1 ||
        body.indexOf("challenge-platform") !== -1 ||
        body.indexOf("cf-browser-verification") !== -1 ||
        body.indexOf("Just a moment") !== -1 ||
        body.indexOf("__cf_chl_") !== -1;
    const suffix = extraReason ? "（" + String(extraReason).trim() + "）" : "";

    if (body.indexOf("3166") !== -1 || body.indexOf("無法閱讀此作品") !== -1 || body.indexOf("无法阅读此作品") !== -1) {
        const regMatch = body.match(/區域\(([A-Z0-9_-]+)\)/i);
        const regStr = regMatch ? ` [当前出口: ${regMatch[1]}]` : "";
        return "当前代理节点所在地区（如日本节点）受东立版权区域限制，请切换为国内直连或港澳台节点" + regStr +
            "（注：东立原创连载如《火凤燎原》/龙少年/星少女/TOUCH+ 支持国内直连免锁区，日漫引进连载仅限港澳台节点）" + suffix;
    }
    if (status === 400 && body.indexOf("Errors") !== -1) {
        try {
            const errJson = JSON.parse(body);
            const firstMsg = errJson && Array.isArray(errJson.Errors) && errJson.Errors[0] && errJson.Errors[0].Message;
            if (firstMsg) {
                return "东立接口拒绝请求：" + String(firstMsg) + "（若为付费章节，请阅读标记免费的连载章节或登录已购东立账号）" + suffix;
            }
        } catch (_) {}
    }
    if (status === 401) {
        return "东立阅读令牌已过期或鉴权失败（HTTP 401）：正在自动刷新匿名凭证，请重试" + suffix;
    }
    if (isCfChallenge && (status === 403 || status === 503)) {
        return "触发网站 Cloudflare 人机验证拦截（并非需要登录账号）：请切换为国内直连或港澳台节点后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被东立服务器拒绝（HTTP 403）：请检查请求头或切换为国内直连/港澳台节点" + suffix;
    }
    if (status === 404) {
        return "目标作品或章节在东立电子书城不存在或已下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁触发源站限流，请稍后再试或切换网络节点（HTTP 429）" + suffix;
    }
    if (status >= 500) {
        return "东立电子书城服务器暂时维护或故障（HTTP " + status + "），请稍后重试" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到东立电子书城或 Firebase 令牌服务，请检查网络与代理分流设置" + suffix;
    }
    return "请求东立电子书城失败（HTTP " + status + "），请稍后重试" + suffix;
}

// 常用漫画检索词简转繁映射表（东立 Search 接口仅索引繁体中文，按严格双字对拆分杜绝错位）
const __TONGLI_S2T_TOKENS = (
    "恋戀 爱愛 斗鬥 罗羅 龙龍 凤鳳 间間 谍諜 猎獵 进進 击擊 电電 锯鋸 蓝藍 监監 狱獄 转轉 剑劍 战戰 导導 " +
    "学學 园園 会會 异異 国國 语語 记記 传傳 说說 风風 云雲 骑騎 师師 圣聖 灵靈 恶惡 灭滅 术術 银銀 钢鋼 " +
    "炼鍊 药藥 医醫 侦偵 杀殺 拥擁 梦夢 约約 与與 东東 书書 载載 单單 专專 区區 费費 试試 阅閱 话話 画畫 " +
    "热熱 门門 纯純 欢歡 乐樂 竞競 惊驚 悬懸 历歷 争爭 励勵 侠俠 机機 场場 节節 轻輕 颜顏 艺藝 舰艦 动動 " +
    "无無 敌敵 双雙 绝絕 巅巔 苍蒼 诛誅 兽獸 宠寵 诡詭 贤賢 总總 复復 统統 丧喪 尸屍 际際 网網 运運 篮籃 " +
    "贼賊 链鏈 过過 莲蓮 宫宮 饭飯 独獨 摇搖 滚滾 胆膽 党黨 触觸 发發 亚亞 尔爾 兰蘭 启啟 录錄 经經 长長 " +
    "滨濱 验驗 边邊 请請 听聽 声聲 赠贈 为為 谈談 图圖 没沒 败敗 吗嗎 队隊 执執 帐帳 樱櫻 仆僕 辉輝 让讓 " +
    "横橫 枪槍 种種 头頭 湾灣 飙飆 虫蟲 脚腳 车車 钻鑽 联聯"
).split(/\s+/);

const __TONGLI_S2T_MAP = (() => {
    const m = Object.create(null);
    for (const tok of __TONGLI_S2T_TOKENS) {
        if (tok && tok.length === 2 && tok[0] !== tok[1]) {
            m[tok[0]] = tok[1];
        }
    }
    return m;
})();

function __toTraditional(str) {
    const s = String(str || "");
    let out = "";
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        out += __TONGLI_S2T_MAP[ch] || ch;
    }
    return out;
}

class Tongli extends ComicSource {
    name = "東立電子書城";

    key = "tongli";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["S级", "日漫", "直连"];

    url = "https://yujunluo.github.io/venera-sources/tongli.js";

    WEB_URL = "https://ebook.tongli.com.tw";

    API_URL = "https://api.tongli.tw";

    FIREBASE_KEY = "AIzaSyAJbYmo7KyhM_7CDXjjFXnp8bdRTNgbUIE";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    TOKEN_TTL_MS = 50 * 60 * 1000;

    settings = {
        only_free_chapters: {
            title: "优先仅显示可读免费/已购章节（关闭后同时显示带 🔒 标记的付费章节）",
            type: "switch",
            default: true,
        },
        free_serial_first: {
            title: "搜索与分类列表优先置顶免费可读连载",
            type: "switch",
            default: true,
        },
    };

    account = {
        login: async (account, pwd) => {
            const email = String(account || "").trim();
            const password = String(pwd || "");
            if (!email || !password) {
                throw new Error("请输入东立电子书城电子邮件与登录密码");
            }
            const url = `https://www.googleapis.com/identitytoolkit/v3/relyingparty/verifyPassword?key=${this.FIREBASE_KEY}`;
            const res = await Network.post(
                url,
                {
                    "User-Agent": this.UA,
                    "Content-Type": "application/json",
                },
                JSON.stringify({
                    email: email,
                    password: password,
                    returnSecureToken: true,
                })
            );
            if (res.status === 400 || res.status === 401) {
                throw new Error("东立账号登录失败：电子邮件或密码错误");
            }
            if (res.status < 200 || res.status >= 300) {
                throw new Error(__wbHttpErr(res, "Firebase 登录服务异常"));
            }
            const dto = JSON.parse(res.body);
            const idToken = dto.idToken || dto.id_token;
            const refreshToken = dto.refreshToken || dto.refresh_token;
            if (!idToken) {
                throw new Error("东立账号登录失败：未返回有效令牌");
            }
            this.saveData("firebase_auth", {
                token: idToken,
                refreshToken: refreshToken || "",
                expires: Date.now() + this.TOKEN_TTL_MS,
                isUser: true,
            });
            return "ok";
        },
        loginWithWebview: {
            url: "https://ebook.tongli.com.tw/member",
            checkStatus: (url, title) => {
                const synced = this._syncFromLocalStorage();
                return !!(synced && synced.isUser && synced.token);
            },
            onLoginSuccess: () => {
                this._syncFromLocalStorage();
            },
        },
        logout: () => {
            this.deleteData("firebase_auth");
            this.deleteData("_localStorage");
            this.deleteData("_cookies");
            try {
                Network.deleteCookies(this.WEB_URL);
            } catch (_) {}
        },
        registerWebsite: "https://ebook.tongli.com.tw/member",
    };

    _syncFromLocalStorage() {
        const ls = this.loadData("_localStorage");
        if (!ls || typeof ls !== "object") return null;
        const keys = Object.keys(ls).filter(k =>
            k.indexOf("firebase:authUser:") === 0 || /firebase.*authUser/i.test(k)
        );
        const cur = this.loadData("firebase_auth");
        for (const k of keys) {
            let obj = ls[k];
            if (typeof obj === "string") {
                try { obj = JSON.parse(obj); } catch (_) { continue; }
            }
            if (!obj || typeof obj !== "object") continue;
            const sts = (obj.stsTokenManager && typeof obj.stsTokenManager === "object")
                ? obj.stsTokenManager
                : obj;
            const accessToken = sts.accessToken || obj.idToken || obj.token || "";
            if (!accessToken) continue;
            const refreshToken = sts.refreshToken || obj.refreshToken || "";
            const rawExp = Number(sts.expirationTime || obj.expires || 0);
            const expires = rawExp > 0
                ? (rawExp > 1e12 ? rawExp : rawExp * 1000)
                : (Date.now() + this.TOKEN_TTL_MS);
            const isUser = obj.isAnonymous === true ? false : true;
            if (cur && cur.isUser && !isUser) continue;
            if (cur && cur.isUser === isUser && cur.token && Number(cur.expires || 0) >= expires &&
                (cur.token === String(accessToken) || Number(cur.expires || 0) > expires)) {
                return cur;
            }
            const next = {
                token: String(accessToken),
                refreshToken: String(refreshToken),
                expires: expires,
                isUser: isUser,
            };
            this.saveData("firebase_auth", next);
            return next;
        }
        return null;
    }

    async _tryPasswordReLogin() {
        const acc = this.loadData("account");
        if (!Array.isArray(acc) || !acc[0] || !acc[1]) return null;
        try {
            await this.account.login(acc[0], acc[1]);
            const next = this.loadData("firebase_auth");
            if (next && next.token) return next.token;
        } catch (_) {}
        return null;
    }

    baseHeaders(token) {
        const hdrs = {
            "User-Agent": this.UA,
            "Accept": "application/json, text/plain, */*",
            "Accept-Language": "zh-TW,zh;q=0.9,zh-CN;q=0.8,en;q=0.7",
            "Origin": this.WEB_URL,
            "Referer": this.WEB_URL + "/",
        };
        if (token) {
            hdrs["Authorization"] = `Bearer ${token}`;
        }
        return hdrs;
    }

    async loginAnonymous(persist = true) {
        const endpoints = [
            `https://www.googleapis.com/identitytoolkit/v3/relyingparty/signupNewUser?key=${this.FIREBASE_KEY}`,
            `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${this.FIREBASE_KEY}`,
        ];
        let lastErr = null;
        for (const ep of endpoints) {
            try {
                const res = await Network.post(
                    ep,
                    {
                        "User-Agent": this.UA,
                        "Content-Type": "application/json",
                    },
                    JSON.stringify({ returnSecureToken: true })
                );
                if (res.status >= 200 && res.status < 300) {
                    const dto = JSON.parse(res.body);
                    const idToken = dto.idToken || dto.id_token;
                    const refreshToken = dto.refreshToken || dto.refresh_token;
                    if (idToken) {
                        if (persist) {
                            this.saveData("firebase_auth", {
                                token: idToken,
                                refreshToken: refreshToken || "",
                                expires: Date.now() + this.TOKEN_TTL_MS,
                                isUser: false,
                            });
                        }
                        return idToken;
                    }
                }
                lastErr = new Error(__wbHttpErr(res, "Firebase 匿名令牌签发失败"));
            } catch (e) {
                lastErr = e;
            }
        }
        throw new Error(
            "获取东立 Firebase 匿名阅读凭证失败：无法连接 googleapis.com，请检查网络或开启代理分流（将 googleapis.com 走代理，api.tongli.tw 走国内直连或港澳台节点）" +
            (lastErr ? ` [${lastErr.message || lastErr}]` : "")
        );
    }

    async refreshFirebaseToken(refreshToken, isUser) {
        let tokenTrulyInvalid = false;
        try {
            const res = await Network.post(
                `https://securetoken.googleapis.com/v1/token?key=${this.FIREBASE_KEY}`,
                {
                    "User-Agent": this.UA,
                    "Content-Type": "application/json",
                },
                JSON.stringify({
                    grant_type: "refresh_token",
                    refresh_token: refreshToken,
                })
            );
            if (res.status >= 200 && res.status < 300) {
                const dto = JSON.parse(res.body);
                const idToken = dto.id_token || dto.idToken;
                const nextRefresh = dto.refresh_token || dto.refreshToken || refreshToken;
                if (idToken) {
                    this.saveData("firebase_auth", {
                        token: idToken,
                        refreshToken: nextRefresh,
                        expires: Date.now() + this.TOKEN_TTL_MS,
                        isUser: !!isUser,
                    });
                    return idToken;
                }
            } else if (res.status === 400 || res.status === 401 || res.status === 403) {
                tokenTrulyInvalid = true;
            }
        } catch (_) {
            // 网络波动失败时保留 isUser 会话，不误删用户登录态
        }

        if (isUser) {
            if (tokenTrulyInvalid) {
                const relogTok = await this._tryPasswordReLogin();
                if (relogTok) return relogTok;
                this.deleteData("firebase_auth");
                this.deleteData("_localStorage");
                return await this.loginAnonymous(true);
            }
            // 临时网络抖动：不覆盖/不删除 isUser 的 firebase_auth，单次用不落盘匿名令牌兜底
            const cur = this.loadData("firebase_auth");
            if (cur && cur.token && cur.expires && Date.now() < Number(cur.expires)) {
                return cur.token;
            }
            return await this.loginAnonymous(false);
        }

        this.deleteData("firebase_auth");
        return await this.loginAnonymous(true);
    }

    async getToken(forceRefresh) {
        let saved = this.loadData("firebase_auth");
        if (!saved || typeof saved !== "object" || !saved.token || !saved.isUser) {
            const synced = this._syncFromLocalStorage();
            if (synced && synced.token) saved = synced;
        }
        if (saved && typeof saved === "object" && saved.token) {
            if (!forceRefresh && saved.expires && Date.now() < Number(saved.expires)) {
                return saved.token;
            }
            if (saved.isUser && !forceRefresh) {
                const lsSynced = this._syncFromLocalStorage();
                if (lsSynced && lsSynced.token && lsSynced.token !== saved.token &&
                    lsSynced.expires && Date.now() < Number(lsSynced.expires)) {
                    return lsSynced.token;
                }
            }
            if (saved.refreshToken) {
                return await this.refreshFirebaseToken(saved.refreshToken, saved.isUser);
            }
            if (saved.isUser) {
                const relogTok = await this._tryPasswordReLogin();
                if (relogTok) return relogTok;
            }
        }
        const relogTok = await this._tryPasswordReLogin();
        if (relogTok) return relogTok;
        return await this.loginAnonymous(true);
    }

    async apiGet(path, needAuth) {
        const doReq = async (forceRefresh) => {
            const tok = needAuth ? await this.getToken(forceRefresh) : "";
            return await Network.get(`${this.API_URL}${path}`, this.baseHeaders(tok));
        };
        let res = await doReq(false);
        if (needAuth && res.status === 401) {
            res = await doReq(true);
        }
        if (res.status < 200 || res.status >= 300) {
            throw new Error(__wbHttpErr(res));
        }
        try {
            return JSON.parse(res.body);
        } catch (_) {
            throw new Error("东立接口返回非 JSON 数据，请稍后重试");
        }
    }

    async postSearchRaw(queryStr) {
        const boundary = "----VeneraTongliForm" + Math.floor(Date.now() / 1000);
        const body =
            `--${boundary}\r\n` +
            `Content-Disposition: form-data; name="SearchStr"\r\n\r\n` +
            `${queryStr}\r\n` +
            `--${boundary}--\r\n`;
        const hdrs = this.baseHeaders("");
        hdrs["Content-Type"] = `multipart/form-data; boundary=${boundary}`;
        const res = await Network.post(`${this.API_URL}/Search`, hdrs, body);
        if (res.status < 200 || res.status >= 300) {
            throw new Error(__wbHttpErr(res));
        }
        try {
            const arr = JSON.parse(res.body);
            return Array.isArray(arr) ? arr : [];
        } catch (_) {
            throw new Error("东立搜索接口返回格式异常");
        }
    }

    fixUrl(u) {
        const s = String(u == null ? "" : u).trim();
        if (!s) return "";
        if (/^https?:\/\//i.test(s)) return s;
        if (s.startsWith("//")) return "https:" + s;
        if (s.startsWith("/")) return this.WEB_URL + s;
        return "https://" + s;
    }

    parseCompoundId(raw) {
        const s = String(raw == null ? "" : raw).trim();
        if (!s) throw new Error("无效的东立作品 ID");
        if (s.includes(",")) {
            const [bgid, ser] = s.split(",");
            return {
                bookGroupId: bgid.trim(),
                isSerial: ser.trim().toLowerCase() !== "false",
            };
        }
        return {
            bookGroupId: s,
            isSerial: true,
        };
    }

    // 评估作品免费可读优先级：全球免锁原创连载 > 免费连载 > 普通连载 > 付费连载 > 付费单行本
    itemPriority(item) {
        if (!item || typeof item !== "object") return 0;
        const stag = String((item.SerialTag && item.SerialTag.Title) || "").trim();
        const title = String(item.BookTitle || item.Title || "").trim();
        const isGlobalOrig = /龍少年|星少女|TOUCH\+|東立原創/.test(stag) || title === "火鳳燎原";
        const isPaidSerial = /付費連載|一迅社專區/.test(stag);
        let score = 0;
        if (item.IsFree === true) score += 40;
        if (item.IsSerial === true) score += isPaidSerial ? 10 : 30;
        if (isGlobalOrig && item.IsSerial === true) score += 25;
        return score;
    }

    toComic(item) {
        if (!item || typeof item !== "object" || !item.BookGroupID) return null;
        const bgid = String(item.BookGroupID).trim();
        const isSerial = item.IsSerial === true;
        const id = `${bgid},${isSerial}`;
        const title = String(item.BookTitle || item.Title || "").trim();
        if (!title) return null;
        const cover = this.fixUrl(item.BookCoverURL || item.CoverURL || "");
        if (!cover) return null;

        const stag = String((item.SerialTag && item.SerialTag.Title) || "").trim();
        const isPaidSerial = /付費連載|一迅社專區/.test(stag);
        const isGlobalOrig = (/龍少年|星少女|TOUCH\+/.test(stag) || title === "火鳳燎原") && isSerial;

        const tags = [];
        if (isGlobalOrig) {
            tags.push("免锁直连");
        }
        if (item.IsFree === true || (isSerial && !isPaidSerial)) {
            tags.push("免费连载");
        } else if (isSerial) {
            tags.push("连载");
        } else {
            tags.push("单行本");
        }
        if (stag && !tags.includes(stag)) {
            tags.push(stag);
        }

        const author = String(item.Author || "").trim();
        const vol = String(item.Vol || "").trim();
        const subTitle = author || vol || stag || (isSerial ? "连载作品" : "单行本");
        return new Comic({
            id: id,
            title: title,
            subTitle: subTitle,
            cover: cover,
            tags: tags,
            description: vol ? `最新：${vol}` : "",
        });
    }

    parseBookList(arr, prioritizeFree) {
        if (!Array.isArray(arr)) return [];
        const list = prioritizeFree
            ? [...arr].sort((a, b) => this.itemPriority(b) - this.itemPriority(a))
            : arr;
        const out = [];
        const seen = new Set();
        for (const it of list) {
            const c = this.toComic(it);
            if (c && !seen.has(c.id)) {
                seen.add(c.id);
                out.push(c);
            }
        }
        return out;
    }

    explore = [
        {
            title: "免费连载精选",
            type: "singlePageWithMultiPart",
            load: async () => {
                const [shelves, rankData] = await Promise.all([
                    this.apiGet("/SellShelf/1", false),
                    this.apiGet("/SellRanking/1", false),
                ]);
                const result = {};
                const rankWeek = rankData && Array.isArray(rankData.RankingSet) && rankData.RankingSet[0]
                    ? rankData.RankingSet[0].Week
                    : [];
                const rankComics = this.parseBookList(rankWeek, true);
                if (rankComics.length) {
                    result["连载人气榜"] = rankComics;
                }
                if (Array.isArray(shelves)) {
                    const targetMap = {
                        "7fe64148-2eda-463c-e2ee-08d6b6560b75": "少年免费连载",
                        "1c263116-e1f0-4ef5-e2f0-08d6b6560b75": "少女免费连载",
                        "597e8fba-9053-4a31-825b-08d5fcf66aaf": "最新连载更新",
                    };
                    for (const sh of shelves) {
                        if (!sh || !sh.BookSetID) continue;
                        const label = targetMap[sh.BookSetID];
                        if (!label) continue;
                        const list = this.parseBookList(sh.Books, true);
                        if (list.length) {
                            result[label] = list;
                        }
                    }
                }
                if (!Object.keys(result).length) {
                    throw new Error("未获取到东立发现页书架数据");
                }
                return result;
            },
        },
        {
            title: "最新上架书架",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const dto = await this.apiGet(
                    `/SellShelf/6e7e5b75-1acd-4b7c-0097-08d6179fc10a/${p}?pageSize=20`,
                    false
                );
                const prioritize = this.loadSetting("free_serial_first") !== false;
                const comics = this.parseBookList(dto && dto.Books, prioritize);
                const totalPage = Number((dto && dto.TotalPage) || 1);
                return {
                    comics: comics,
                    maxPage: Math.max(1, totalPage),
                };
            },
        },
    ];

    category = {
        title: "東立電子書城",
        parts: [
            {
                name: "免费连载与原创刊物",
                type: "fixed",
                itemType: "category",
                categories: [
                    "龙少年 (直连免锁)",
                    "星少女 (直连免锁)",
                    "TOUCH+ (直连免锁)",
                    "免费少年连载",
                    "免费少女连载",
                    "最新连载上架",
                    "新少年快报",
                    "宝岛少年EX",
                    "最新单行本",
                    "2026动画新番",
                ],
                categoryParams: [
                    "tag:#龍少年",
                    "tag:#星少女",
                    "tag:#TOUCH+",
                    "shelf:7fe64148-2eda-463c-e2ee-08d6b6560b75",
                    "shelf:1c263116-e1f0-4ef5-e2f0-08d6b6560b75",
                    "shelf:597e8fba-9053-4a31-825b-08d5fcf66aaf",
                    "tag:#新少年快報",
                    "tag:#寶島少年EX",
                    "shelf:6e7e5b75-1acd-4b7c-0097-08d6179fc10a",
                    "shelf:9618d0b5-a79b-4621-3c54-08de8ec909a1",
                ],
            },
            {
                name: "题材与出版社标签",
                type: "fixed",
                itemType: "category",
                categories: [
                    "原创", "少年", "少女", "恋爱", "奇幻", "校园",
                    "热血战斗", "搞笑", "动画化", "紫界", "已完结",
                    "讲谈社", "集英社", "小学馆",
                ],
                categoryParams: [
                    "tag:#原創", "tag:#少年", "tag:#少女", "tag:#戀愛", "tag:#奇幻", "tag:#校園",
                    "tag:#熱血戰鬥", "tag:#搞笑", "tag:#動畫化", "tag:#紫界", "tag:#已完結",
                    "tag:#講談社", "tag:#集英社", "tag:#小學館",
                ],
            },
        ],
        enableRankingPage: true,
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const p = Math.max(1, Number(page) || 1);
            const spec = String(param || "tag:#龍少年").trim();
            const modeOpt = (options && options[0]) || "free_first";
            const onlySerial = modeOpt === "serial_only";
            const prioritize = modeOpt !== "raw_order";

            if (spec.startsWith("shelf:")) {
                const shelfId = spec.slice("shelf:".length);
                const dto = await this.apiGet(`/SellShelf/${shelfId}/${p}?pageSize=20`, false);
                let books = Array.isArray(dto && dto.Books) ? dto.Books : [];
                if (onlySerial) {
                    const filtered = books.filter(b => b && b.IsSerial === true);
                    if (filtered.length > 0) books = filtered;
                }
                const comics = this.parseBookList(books, prioritize);
                const totalPage = Number((dto && dto.TotalPage) || 1);
                return {
                    comics: comics,
                    maxPage: Math.max(1, totalPage),
                };
            }

            const tagQuery = spec.startsWith("tag:") ? spec.slice("tag:".length) : spec;
            let rawList = await this.postSearchRaw(tagQuery);
            if (onlySerial) {
                const serials = rawList.filter(b => b && b.IsSerial === true);
                if (serials.length > 0) rawList = serials;
            }
            const allComics = this.parseBookList(rawList, prioritize);
            const pageSize = 24;
            const maxPage = Math.max(1, Math.ceil(allComics.length / pageSize));
            const start = (p - 1) * pageSize;
            return {
                comics: allComics.slice(start, start + pageSize),
                maxPage: maxPage,
            };
        },
        optionList: [
            {
                options: [
                    "free_first-免费连载优先",
                    "serial_only-仅看连载版",
                    "raw_order-源站默认顺序",
                ],
            },
        ],
        ranking: {
            options: [
                "1_0_Week-连载周榜",
                "1_0_Month-连载月榜",
                "1_1_Week-少年周榜",
                "1_2_Week-少女周榜",
                "1_3_Week-紫界周榜",
                "1_4_Week-唯美周榜",
                "2_0_Week-单行本周榜",
                "2_0_Month-单行本月榜",
            ],
            load: async (option, page) => {
                const parts = String(option || "1_0_Week").split("_");
                const rType = parts[0] || "1";
                const setIdx = Number(parts[1] || 0);
                const period = parts[2] === "Month" ? "Month" : "Week";
                const data = await this.apiGet(`/SellRanking/${rType}`, false);
                const setObj = data && Array.isArray(data.RankingSet) ? data.RankingSet[setIdx] : null;
                const list = setObj && Array.isArray(setObj[period]) ? setObj[period] : [];
                return {
                    comics: this.parseBookList(list, false),
                    maxPage: 1,
                };
            },
        },
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = Math.max(1, Number(page) || 1);
            const tradKw = __toTraditional(kw);
            let rawList = await this.postSearchRaw(tradKw);
            if (!rawList.length && tradKw !== kw) {
                rawList = await this.postSearchRaw(kw);
            }
            const prioritize = this.loadSetting("free_serial_first") !== false;
            const allComics = this.parseBookList(rawList, prioritize);
            const pageSize = 24;
            const maxPage = Math.max(1, Math.ceil(allComics.length / pageSize));
            const start = (p - 1) * pageSize;
            return {
                comics: allComics.slice(start, start + pageSize),
                maxPage: maxPage,
            };
        },
        optionList: [],
    };

    comic = {
        loadInfo: async (id) => {
            const parsed = this.parseCompoundId(id);
            let bgid = parsed.bookGroupId;
            let isSerial = parsed.isSerial;

            let detail = null;
            try {
                detail = await this.apiGet(`/Book?bookGroupID=${encodeURIComponent(bgid)}&isSerial=${isSerial}`, false);
            } catch (e) {
                if (!String(id).includes(",")) {
                    isSerial = !isSerial;
                    detail = await this.apiGet(`/Book?bookGroupID=${encodeURIComponent(bgid)}&isSerial=${isSerial}`, false);
                } else {
                    throw e;
                }
            }
            if (!detail || typeof detail !== "object") {
                throw new Error("未获取到东立作品详情");
            }

            const volsRaw = await this.apiGet(
                `/Book/BookVol/${encodeURIComponent(bgid)}?bookID=null&isSerial=${isSerial}`,
                true
            );
            const vols = Array.isArray(volsRaw) ? volsRaw.filter(v => v && v.BookID && v.IsUpcoming !== true) : [];
            if (!vols.length) {
                throw new Error("该作品暂无可用章节");
            }

            const onlyFreeSetting = this.loadSetting("only_free_chapters") !== false;
            const readableVols = vols.filter(v => v.IsFree === true || v.IsPurchased === true);
            const chosenVols = (onlyFreeSetting && readableVols.length > 0) ? readableVols : vols;

            const chapters = new Map();
            for (const v of chosenVols) {
                const bid = String(v.BookID).trim();
                const volName = String(v.Vol || "章节").trim();
                const isReadable = v.IsFree === true || v.IsPurchased === true;
                const label = isReadable ? volName : `🔒 ${volName}`;
                if (!chapters.has(bid)) {
                    chapters.set(bid, label);
                }
            }
            if (!chapters.size) {
                throw new Error("该作品暂无可用章节");
            }

            const title = String(detail.Title || "").trim();
            if (!title) throw new Error("作品标题缺失");
            const cover = this.fixUrl(detail.CoverURL || "");
            if (!cover) throw new Error("作品封面缺失");

            const authors = Array.isArray(detail.Authors)
                ? detail.Authors.map(a => {
                    if (!a || !a.Name) return "";
                    const nm = String(a.Name).trim();
                    const tl = String(a.Title || "").trim();
                    return tl ? `${tl}：${nm}` : nm;
                }).filter(Boolean)
                : [];

            const tags = {};
            if (authors.length) tags["作者"] = authors;
            tags["类型"] = [isSerial ? "连载期刊" : "单行本"];
            tags["阅读权限"] = [
                readableVols.length > 0
                    ? `含 ${readableVols.length} 话免费/已购章节`
                    : "付费作品（需东立账号购入）",
            ];

            let recommend = [];
            try {
                const recArr = await this.apiGet(`/Book/MutualsLike/${encodeURIComponent(bgid)}`, false);
                recommend = this.parseBookList(recArr, true).slice(0, 8);
            } catch (_) {}

            return new ComicDetails({
                title: title,
                subTitle: authors.join("、"),
                cover: cover,
                description: String(detail.Introduction || "").trim(),
                tags: tags,
                chapters: chapters,
                recommend: recommend,
                url: `${this.WEB_URL}/book?id=${bgid}&isGroup=true&isSerials=${isSerial}`,
            });
        },

        loadEp: async (comicId, epId) => {
            const bid = String(epId == null ? "" : epId).trim();
            if (!bid || bid === "0") {
                throw new Error("无效的东立章节 ID");
            }
            const pdata = await this.apiGet(`/Comic/sas/${encodeURIComponent(bid)}`, true);
            const rawPages = (pdata && Array.isArray(pdata.Pages)) ? pdata.Pages : [];
            const images = rawPages
                .map(p => this.fixUrl(p && p.ImageURL))
                .filter(u => /^https?:\/\//i.test(u));
            if (!images.length) {
                throw new Error("未获取到正版章节图片列表（该章节可能需要购买或受版权区域限制）");
            }
            return { images: images };
        },

        onImageLoad: (url, comicId, epId) => ({
            url: this.fixUrl(url),
            headers: {
                "User-Agent": this.UA,
                "Referer": this.WEB_URL + "/",
                "Origin": this.WEB_URL,
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            },
        }),

        onThumbnailLoad: (url) => ({
            url: this.fixUrl(url),
            headers: {
                "User-Agent": this.UA,
                "Referer": this.WEB_URL + "/",
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            },
        }),

        link: {
            domains: ["ebook.tongli.com.tw"],
            linkToId: (url) => {
                const s = String(url || "");
                const idMatch = s.match(/[?&]id=([0-9a-fA-F-]{36})/);
                if (!idMatch) return null;
                const serMatch = s.match(/[?&]isSerials=(true|false)/i);
                const ser = serMatch ? serMatch[1].toLowerCase() : "true";
                return `${idMatch[1]},${ser}`;
            },
        },
    };
}
