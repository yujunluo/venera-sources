/**
 * Swarm (swarm.ws) Venera 漫画源
 * 版本: 1.0.0
 * 协议说明:
 *   - 热门/最新/筛选/搜索走 https://swarm.ws/api/* JSON 接口
 *   - 漫画详情走 Next.js RSC 流式载荷 (rsc: 1) 平衡括号提取 initialData
 *   - 章节图片走 https://swarm.ws/api/sp (纯 JS AES-256-CBC + SHA-256 载荷加密)
 *   - 默认优先筛选中文章节（无中文时自动回退英文/可用语种），并支持在源设置中切换语种策略与 18+ 开关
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
    if (status === 401) {
        return "源站接口鉴权异常（HTTP 401，该站无需注册登录）：加密载荷校验未通过或临时会话失效，请刷新重试" + suffix;
    }
    if (isCfChallenge && (status === 403 || status === 503)) {
        return "触发网站 Cloudflare 人机验证拦截（并非需要登录账号）：请切换网络或代理节点后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被 Swarm 源站拒绝（HTTP 403）：可能是当前节点地区受限或触发防爬拦截，建议切换网络或代理节点" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在 Swarm 源站不存在或已被移除（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁被 Swarm 源站临时限流（HTTP 429），请稍候再试或切换代理节点" + suffix;
    }
    if (status === 502 || status === 504) {
        return "Swarm 图床或源站节点暂时网关异常（HTTP " + status + "，部分早期历史章节在 cash.swarm.ws 节点偶发 502 故障，并非软件问题），请稍后重试或切换其他上传源章节" + suffix;
    }
    if (status >= 500) {
        return "Swarm 源站服务器暂时故障或维护中（HTTP " + status + "），并非软件问题，请稍后重试" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到 Swarm 服务器，请检查网络或代理设置" + suffix;
    }
    return "请求 Swarm 源站失败（HTTP " + status + "），请稍后重试" + suffix;
}

// 纯 JS 标准 AES-256-CBC PKCS#7 加密实现（零外部依赖，兼容 QuickJS 纯净沙箱）
const __SWARM_AES = (() => {
    const SBOX = new Uint8Array(256);
    const RCON = new Uint8Array([0x00, 0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36]);
    (() => {
        const p = new Uint8Array(256);
        const q = new Uint8Array(256);
        let x = 1;
        for (let i = 0; i < 255; i++) {
            p[i] = x;
            q[x] = i;
            x ^= (x << 1) ^ ((x & 0x80) ? 0x11b : 0);
        }
        p[255] = 1;
        SBOX[0] = 0x63;
        for (let i = 1; i < 256; i++) {
            let y = p[255 - q[i]];
            let s = y;
            for (let r = 0; r < 4; r++) {
                y = ((y << 1) | (y >>> 7)) & 0xff;
                s ^= y;
            }
            SBOX[i] = s ^ 0x63;
        }
    })();

    function xtime(a) {
        return ((a << 1) ^ ((a & 0x80) ? 0x1b : 0)) & 0xff;
    }

    function expandKey256(key32) {
        const w = new Uint8Array(240); // 15 round keys * 16 bytes
        w.set(key32.subarray(0, 32), 0);
        const temp = new Uint8Array(4);
        let bytesGenerated = 32;
        let rconIter = 1;
        while (bytesGenerated < 240) {
            for (let i = 0; i < 4; i++) temp[i] = w[bytesGenerated - 4 + i];
            if (bytesGenerated % 32 === 0) {
                const t = temp[0];
                temp[0] = SBOX[temp[1]] ^ RCON[rconIter++];
                temp[1] = SBOX[temp[2]];
                temp[2] = SBOX[temp[3]];
                temp[3] = SBOX[t];
            } else if (bytesGenerated % 32 === 16) {
                for (let i = 0; i < 4; i++) temp[i] = SBOX[temp[i]];
            }
            for (let i = 0; i < 4; i++) {
                w[bytesGenerated] = w[bytesGenerated - 32] ^ temp[i];
                bytesGenerated++;
            }
        }
        return w;
    }

    function encryptBlock(block16, roundKeys) {
        const s = new Uint8Array(16);
        for (let i = 0; i < 16; i++) s[i] = block16[i] ^ roundKeys[i];
        const tmp = new Uint8Array(16);

        for (let round = 1; round <= 14; round++) {
            for (let i = 0; i < 16; i++) tmp[i] = SBOX[s[i]];
            // ShiftRows (column-major state)
            s[0] = tmp[0];  s[4] = tmp[4];  s[8] = tmp[8];   s[12] = tmp[12];
            s[1] = tmp[5];  s[5] = tmp[9];  s[9] = tmp[13];  s[13] = tmp[1];
            s[2] = tmp[10]; s[6] = tmp[14]; s[10] = tmp[2];  s[14] = tmp[6];
            s[3] = tmp[15]; s[7] = tmp[3];  s[11] = tmp[7];  s[15] = tmp[11];

            if (round < 14) {
                for (let c = 0; c < 16; c += 4) {
                    const a0 = s[c], a1 = s[c + 1], a2 = s[c + 2], a3 = s[c + 3];
                    const t = a0 ^ a1 ^ a2 ^ a3;
                    s[c] = a0 ^ t ^ xtime(a0 ^ a1);
                    s[c + 1] = a1 ^ t ^ xtime(a1 ^ a2);
                    s[c + 2] = a2 ^ t ^ xtime(a2 ^ a3);
                    s[c + 3] = a3 ^ t ^ xtime(a3 ^ a0);
                }
            }
            const rkOffset = round * 16;
            for (let i = 0; i < 16; i++) s[i] ^= roundKeys[rkOffset + i];
        }
        return s;
    }

    function encryptCbcPkcs7(plainBytes, key32, iv16) {
        const roundKeys = expandKey256(key32);
        const padLen = 16 - (plainBytes.length % 16);
        const padded = new Uint8Array(plainBytes.length + padLen);
        padded.set(plainBytes, 0);
        for (let i = plainBytes.length; i < padded.length; i++) padded[i] = padLen;

        const out = new Uint8Array(padded.length);
        let prev = iv16;
        const blk = new Uint8Array(16);
        for (let off = 0; off < padded.length; off += 16) {
            for (let i = 0; i < 16; i++) blk[i] = padded[off + i] ^ prev[i];
            const enc = encryptBlock(blk, roundKeys);
            out.set(enc, off);
            prev = enc;
        }
        return out;
    }

    return { encryptCbcPkcs7 };
})();

class SwarmComic extends ComicSource {
    name = "Swarm";

    key = "swarm_comic";

    version = "1.0.2";

    minAppVersion = "1.4.0";

    tags = ["A级", "综合", "英文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/swarm_comic.js";

    HOST = "https://swarm.ws";

    PAYLOAD_SECRET = "swarm-browser-payload-v1";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    GENRES = [
        "Action", "Adventure", "Comedy", "Drama", "Fantasy", "Historical",
        "Horror", "Isekai", "Martial Arts", "Mecha", "Mystery", "Psychological",
        "Romance", "School Life", "Sci-Fi", "Slice of Life", "Sports",
        "Supernatural", "Thriller", "Tragedy", "Wuxia",
    ];

    settings = {
        lang: {
            title: "章节语种策略",
            type: "select",
            options: [
                { value: "zh_first", text: "优先中文（无中文自动回退英文/全部）" },
                { value: "zh", text: "仅看中文 (zh / zh-hk / zh-tw)" },
                { value: "en", text: "仅看英文 (en)" },
                { value: "all", text: "显示全部语种" },
            ],
            default: "zh_first",
        },
        chapterMode: {
            title: "同话多源去重",
            type: "select",
            options: [
                { value: "chapter", text: "每话精选最优单源（自动内置备用源回退）" },
                { value: "group", text: "按上传组展示" },
            ],
            default: "chapter",
        },
        showAdult: {
            title: "显示 18+ 成人内容",
            type: "switch",
            default: false,
        },
    };

    showAdultPref() {
        try {
            return Boolean(this.loadSetting("showAdult"));
        } catch (e) {
            return false;
        }
    }

    langPref() {
        try {
            return String(this.loadSetting("lang") || "zh_first");
        } catch (e) {
            return "zh_first";
        }
    }

    chapterModePref() {
        try {
            return String(this.loadSetting("chapterMode") || "chapter");
        } catch (e) {
            return "chapter";
        }
    }

    headers(referer, extra) {
        const h = {
            "User-Agent": this.UA,
            "Accept": "application/json, text/plain, */*",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": referer || (this.HOST + "/"),
        };
        if (extra) {
            for (const k of Object.keys(extra)) h[k] = extra[k];
        }
        return h;
    }

    coverUrl(rawCover) {
        const s = String(rawCover == null ? "" : rawCover).trim();
        if (!s) return "";
        // cum.swarm.ws 存储桶直访返回 404，必须按官方规则转换为 https://swarm.ws/covers/<path>
        const mCum = s.match(/^https?:\/\/cum\.swarm\.ws\/(.+)$/i);
        if (mCum) {
            return this.HOST + "/covers/" + mCum[1].replace(/^\/+/, "");
        }
        if (/^https?:\/\/swarm\.ws\//i.test(s)) return s;
        if (s.startsWith("/")) return this.HOST + s;
        if (/^https?:\/\//i.test(s)) {
            return this.HOST + "/api/image-proxy?url=" + encodeURIComponent(s);
        }
        return this.HOST + "/covers/" + s;
    }

    extractSlug(raw) {
        const s = String(raw == null ? "" : raw).trim();
        if (!s) throw new Error("无效的 Swarm 漫画标识");
        const m = s.match(/\/comic\/([^/?#]+)/i);
        const slug = (m ? m[1] : s).trim();
        if (!slug) throw new Error("无法解析 Swarm 漫画标识: " + s);
        return slug;
    }

    itemToComic(item) {
        if (!item || typeof item !== "object") return null;
        const slug = String(item.url || item.link || "").trim();
        const title = String(item.title || item.manga_title || "").trim();
        if (!slug || !title) return null;
        const rawCover = (Array.isArray(item.covers) && item.covers.length > 0 ? item.covers[0] : null) || item.cover || "";
        const cover = this.coverUrl(rawCover);
        const sub = item.chapter != null
            ? ("Ch." + String(item.chapter))
            : (item.status ? String(item.status) : "");
        const tags = Array.isArray(item.genres)
            ? item.genres.slice(0, 4).map(g => String(g || "").trim()).filter(Boolean)
            : [];
        return new Comic({
            id: slug,
            title: title,
            subtitle: sub,
            cover: cover,
            description: item.description ? String(item.description).replace(/\s+/g, " ").trim() : "",
            tags: tags,
        });
    }

    async apiGet(pathAndQuery) {
        const res = await Network.get(this.HOST + pathAndQuery, this.headers());
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        try {
            return JSON.parse(res.body);
        } catch (e) {
            throw new Error("Swarm 接口返回格式异常，无法解析 JSON");
        }
    }

    async fetchPopular(page, limit) {
        const p = Number(page) > 0 ? Number(page) : 1;
        const lim = limit || 30;
        const offset = (p - 1) * lim;
        const showAdult = this.showAdultPref();
        const data = await this.apiGet("/api/analytics/popular?window=7d&limit=" + lim + "&offset=" + offset);
        const rows = Array.isArray(data && data.data) ? data.data : [];
        const comics = [];
        const seen = new Set();
        for (const r of rows) {
            if (!showAdult && r && r.nsfw === true) continue;
            const c = this.itemToComic(r);
            if (c && !seen.has(c.id)) {
                seen.add(c.id);
                comics.push(c);
            }
        }
        const total = Number(data && data.total) || 0;
        const maxPage = total > offset + rows.length ? p + 1 : p;
        return { comics: comics, maxPage: maxPage };
    }

    async fetchLatest(page, limit) {
        const p = Number(page) > 0 ? Number(page) : 1;
        const lim = limit || 40;
        const adultStr = this.showAdultPref() ? "true" : "false";
        const data = await this.apiGet(
            "/api/latest?limit=" + lim + "&filter=new&nsfw=" + adultStr + "&suggestive=" + adultStr + "&page=" + p
        );
        const rows = Array.isArray(data && data.data) ? data.data : [];
        const comics = [];
        const seen = new Set();
        for (const r of rows) {
            const c = this.itemToComic(r);
            if (c && !seen.has(c.id)) {
                seen.add(c.id);
                comics.push(c);
            }
        }
        const maxPage = data && data.hasMore ? p + 1 : p;
        return { comics: comics, maxPage: maxPage };
    }

    async fetchFiltered(page, extraParams) {
        const p = Number(page) > 0 ? Number(page) : 1;
        const lim = 30;
        const offset = (p - 1) * lim;
        const qs = ["limit=" + lim, "offset=" + offset];
        if (extraParams) {
            for (const kv of extraParams) {
                if (kv) qs.push(kv);
            }
        }
        const data = await this.apiGet("/api/manga/filtered?" + qs.join("&"));
        const rows = Array.isArray(data && data.data) ? data.data : [];
        const comics = [];
        const seen = new Set();
        for (const r of rows) {
            const c = this.itemToComic(r);
            if (c && !seen.has(c.id)) {
                seen.add(c.id);
                comics.push(c);
            }
        }
        const total = Number(data && data.total) || 0;
        const maxPage = (rows.length > 0 && total > offset + rows.length) ? p + 1 : p;
        return { comics: comics, maxPage: maxPage };
    }

    explore = [
        {
            title: "精选发现",
            type: "singlePageWithMultiPart",
            load: async () => {
                const adultQs = this.showAdultPref() ? [] : ["nsfw=false", "suggestive=false"];
                const [latest, popular, manhua] = await Promise.all([
                    this.fetchLatest(1, 24),
                    this.fetchPopular(1, 20),
                    this.fetchFiltered(1, ["order=last_updated", "types=Manhua,manhua"].concat(adultQs)),
                ]);
                const out = {};
                if (latest.comics.length) out["最新连载更新"] = latest.comics;
                if (manhua.comics.length) out["国漫精选 (Manhua)"] = manhua.comics;
                if (popular.comics.length) out["热门趋势"] = popular.comics;
                return out;
            },
        },
        {
            title: "最新更新",
            type: "multiPageComicList",
            load: async (page) => this.fetchLatest(page, 40),
        },
        {
            title: "七日热门",
            type: "multiPageComicList",
            load: async (page) => this.fetchPopular(page, 30),
        },
    ];

    category = {
        title: "漫画分类",
        parts: [
            {
                name: "漫画类型",
                type: "fixed",
                categories: [
                    { label: "全部", target: { page: "category", attributes: { category: "全部", param: "all" } } },
                    { label: "国漫 (Manhua)", target: { page: "category", attributes: { category: "国漫", param: "type:Manhua,manhua" } } },
                    { label: "韩漫 (Manhwa)", target: { page: "category", attributes: { category: "韩漫", param: "type:Manhwa,manhwa" } } },
                    { label: "日漫 (Manga)", target: { page: "category", attributes: { category: "日漫", param: "type:Manga,manga" } } },
                    { label: "美漫 (Comic)", target: { page: "category", attributes: { category: "美漫", param: "type:Comic,comic" } } },
                ],
            },
            {
                name: "题材标签",
                type: "fixed",
                categories: this.GENRES.map(g => ({
                    label: g,
                    target: { page: "category", attributes: { category: g, param: "genre:" + g } },
                })),
            },
        ],
        enableRankingPage: true,
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const pStr = String(param || "");
            const order = (options && options[0]) ? options[0] : "last_updated";
            const contentOpt = (options && options[1]) ? options[1] : (this.showAdultPref() ? "all" : "safe");

            const qs = ["order=" + encodeURIComponent(order)];
            if (pStr.startsWith("type:")) {
                qs.push("types=" + encodeURIComponent(pStr.slice(5)));
            } else if (pStr.startsWith("genre:")) {
                qs.push("genres=" + encodeURIComponent(pStr.slice(6)));
            }
            if (contentOpt === "safe") {
                qs.push("nsfw=false");
                qs.push("suggestive=false");
            } else if (contentOpt === "nsfw") {
                qs.push("nsfw=true");
            }
            return this.fetchFiltered(page, qs);
        },
        optionList: [
            {
                label: "排序",
                options: [
                    "last_updated-最近更新",
                    "title-标题字母",
                ],
            },
            {
                label: "分级",
                options: [
                    "safe-全年龄",
                    "all-全部内容",
                    "nsfw-仅18+",
                ],
            },
        ],
        ranking: {
            options: [
                "7d-七日热门榜",
            ],
            load: async (option, page) => this.fetchPopular(page, 30),
        },
    };

    search = {
        load: async (keyword, options, page) => {
            const q = String(keyword || "").trim();
            if (!q) return this.fetchPopular(page, 30);
            const p = Number(page) > 0 ? Number(page) : 1;
            const lim = 20;
            const offset = (p - 1) * lim;
            const contentOpt = (options && options[0]) ? options[0] : (this.showAdultPref() ? "all" : "safe");
            const qs = [
                "title=" + encodeURIComponent(q),
                "limit=" + lim,
                "offset=" + offset,
            ];
            if (contentOpt === "safe") {
                qs.push("nsfw=false");
                qs.push("suggestive=false");
            } else if (contentOpt === "nsfw") {
                qs.push("nsfw=true");
            }
            const data = await this.apiGet("/api/comic/search?" + qs.join("&"));
            const rows = Array.isArray(data && data.data) ? data.data : [];
            const comics = [];
            const seen = new Set();
            for (const r of rows) {
                const c = this.itemToComic(r);
                if (c && !seen.has(c.id)) {
                    seen.add(c.id);
                    comics.push(c);
                }
            }
            const total = Number(data && data.total) || 0;
            const maxPage = (rows.length > 0 && total > offset + rows.length) ? p + 1 : p;
            return { comics: comics, maxPage: maxPage };
        },
        optionList: [
            {
                label: "分级",
                options: [
                    "safe-全年龄",
                    "all-全部内容",
                    "nsfw-仅18+",
                ],
            },
        ],
    };

    extractInitialDataFromRsc(rscText) {
        const marker = "\"initialData\"";
        const idx = rscText.indexOf(marker);
        if (idx < 0) return null;
        const start = rscText.indexOf("{", idx + marker.length);
        if (start < 0) return null;

        let depth = 0;
        let inStr = false;
        let esc = false;
        let end = -1;
        for (let i = start; i < rscText.length; i++) {
            const ch = rscText[i];
            if (inStr) {
                if (esc) esc = false;
                else if (ch === "\\") esc = true;
                else if (ch === "\"") inStr = false;
            } else {
                if (ch === "\"") inStr = true;
                else if (ch === "{") depth++;
                else if (ch === "}") {
                    depth--;
                    if (depth === 0) {
                        end = i + 1;
                        break;
                    }
                }
            }
        }
        if (end < 0) return null;
        try {
            return JSON.parse(rscText.slice(start, end));
        } catch (e) {
            return null;
        }
    }

    resolveRscRef(rawVal, rscText) {
        const s = String(rawVal == null ? "" : rawVal);
        if (s === "$undefined") return "";
        const m = s.match(/^\$([0-9a-f]+)$/i);
        if (!m) return s;
        const refId = m[1];
        // 查找 RSC 文本块 `<refId>:T<hexLen>,<content>` 或 `<refId>:"..."`
        const reStr = new RegExp("(?:^|\\n)" + refId + ":\"((?:[^\"\\\\]|\\\\.)*)\"");
        const ms = reStr.exec(rscText);
        if (ms) {
            try { return JSON.parse("\"" + ms[1] + "\""); } catch (e) {}
        }
        const reT = new RegExp("(?:^|\\n)" + refId + ":T[0-9a-f]+,([\\s\\S]{1,4000})");
        const mt = reT.exec(rscText);
        if (mt) {
            const lineEnd = mt[1].indexOf("\n");
            return (lineEnd > 0 ? mt[1].slice(0, lineEnd) : mt[1]).trim();
        }
        return "";
    }

    cleanRscStr(val) {
        if (val == null || val === "$undefined") return "";
        const s = String(val).trim();
        return /^\$[0-9a-f]+$/i.test(s) ? "" : s;
    }

    uploaderOf(ch) {
        return this.cleanRscStr(ch.source_name) ||
            this.cleanRscStr(ch.source) ||
            this.cleanRscStr(ch.scan_group) ||
            "swarmws";
    }

    buildChaptersMap(allChapters) {
        const valid = Array.isArray(allChapters)
            ? allChapters.filter(c => c && c.id && c.number != null)
            : [];
        if (!valid.length) return {};

        const pref = this.langPref();
        const zhSet = new Set(["zh", "zh-hk", "zh-tw", "zh-cn", "cn"]);
        let pool = [];
        let showLangTag = false;

        if (pref === "zh") {
            pool = valid.filter(c => zhSet.has(String(c.lang || "").toLowerCase()));
        } else if (pref === "en") {
            pool = valid.filter(c => String(c.lang || "").toLowerCase() === "en");
        } else if (pref === "all") {
            pool = valid;
            showLangTag = true;
        } else {
            // zh_first: 优先筛中文章节；若该作品尚无中文译本，自动回退英文或全部可用章节
            const zhOnly = valid.filter(c => zhSet.has(String(c.lang || "").toLowerCase()));
            if (zhOnly.length > 0) {
                pool = zhOnly;
            } else {
                const enOnly = valid.filter(c => String(c.lang || "").toLowerCase() === "en");
                if (enOnly.length > 0) {
                    pool = enOnly;
                } else {
                    pool = valid;
                    showLangTag = true;
                }
            }
        }
        if (!pool.length) return {};

        // 按 Swarm 官方逻辑比较同一话不同上传源优先级：official 优先，其次 rank 字母最小
        const comparePick = (a, b) => {
            const ua = this.uploaderOf(a).toLowerCase();
            const ub = this.uploaderOf(b).toLowerCase();
            const oa = ua.startsWith("official") ? 0 : 1;
            const ob = ub.startsWith("official") ? 0 : 1;
            if (oa !== ob) return oa - ob;
            const ra = this.cleanRscStr(a.rank) || "~";
            const rb = this.cleanRscStr(b.rank) || "~";
            if (ra !== rb) return ra < rb ? -1 : 1;
            return 0;
        };

        const mode = this.chapterModePref();
        const entries = [];

        if (mode === "group") {
            const grouped = new Map();
            for (const ch of pool) {
                const grp = this.uploaderOf(ch).replace(/\d+$/, "");
                const lang = String(ch.lang || "").toLowerCase();
                const k = String(ch.number) + "@@" + lang + "@@" + grp;
                if (!grouped.has(k)) grouped.set(k, []);
                grouped.get(k).push(ch);
            }
            for (const list of grouped.values()) {
                list.sort(comparePick);
                const best = list[0];
                const altIds = list.slice(0, 3).map(x => String(x.id)).join("|");
                const epKey = altIds + "@" + String(best.number);
                const numLabel = "第 " + String(best.number) + " 话";
                const grpLabel = this.uploaderOf(best);
                const langPrefix = showLangTag ? ("[" + String(best.lang || "") + "] ") : "";
                entries.push({
                    numVal: parseFloat(best.number),
                    numStr: String(best.number),
                    epKey: epKey,
                    title: langPrefix + numLabel + " (" + grpLabel + ")",
                });
            }
        } else {
            // 每话精选最优源，并将同话最多 3 个备用上传源 ID 编码入 epKey，遇到单源失效/502 时自动回退
            const byNum = new Map();
            for (const ch of pool) {
                const lang = showLangTag ? String(ch.lang || "").toLowerCase() : "";
                const k = String(ch.number) + (lang ? ("@@" + lang) : "");
                if (!byNum.has(k)) byNum.set(k, []);
                byNum.get(k).push(ch);
            }
            for (const list of byNum.values()) {
                list.sort(comparePick);
                const best = list[0];
                const altIds = list.slice(0, 3).map(x => String(x.id)).join("|");
                const epKey = altIds + "@" + String(best.number);
                const langPrefix = showLangTag ? ("[" + String(best.lang || "") + "] ") : "";
                const rawTitle = this.cleanRscStr(best.title);
                let chLabel = "第 " + String(best.number) + " 话";
                if (rawTitle && !/^chapter\s*0*\d+(\.\d+)?$/i.test(rawTitle)) {
                    chLabel += " " + rawTitle;
                }
                entries.push({
                    numVal: parseFloat(best.number),
                    numStr: String(best.number),
                    epKey: epKey,
                    title: langPrefix + chLabel,
                });
            }
        }

        // 按话数从小到大正序排列（最早 -> 最新）
        entries.sort((a, b) => {
            const na = Number.isFinite(a.numVal) ? a.numVal : 999999;
            const nb = Number.isFinite(b.numVal) ? b.numVal : 999999;
            if (na !== nb) return na - nb;
            return a.numStr.localeCompare(b.numStr);
        });

        const chapters = {};
        for (const e of entries) {
            if (!Object.prototype.hasOwnProperty.call(chapters, e.epKey)) {
                chapters[e.epKey] = e.title;
            }
        }
        return chapters;
    }

    encryptPagePayload(chapterId) {
        const jsonStr = JSON.stringify({
            chapterId: String(chapterId),
            nocache: false,
            clean: false,
            force: false,
        });
        const keyBuf = Convert.sha256(Convert.encodeUtf8(this.PAYLOAD_SECRET));
        const key32 = new Uint8Array(keyBuf);
        const iv16 = new Uint8Array(16);
        for (let i = 0; i < 16; i++) {
            iv16[i] = randomInt(0, 255) & 0xff;
        }
        const plainBytes = new Uint8Array(Convert.encodeUtf8(jsonStr));
        const cipherBytes = __SWARM_AES.encryptCbcPkcs7(plainBytes, key32, iv16);
        return Convert.hexEncode(iv16.buffer) + ":" + Convert.hexEncode(cipherBytes.buffer);
    }

    comic = {
        loadInfo: async (id) => {
            const slug = this.extractSlug(id);
            const rscUrl = this.HOST + "/comic/" + encodeURIComponent(slug) + "?_rsc=1";
            const res = await Network.get(rscUrl, this.headers(this.HOST + "/", {
                "rsc": "1",
                "Accept": "*/*",
            }));
            if (res.status !== 200) {
                throw new Error(__wbHttpErr(res));
            }
            const rscBody = String(res.body || "");
            const initData = this.extractInitialDataFromRsc(rscBody);
            if (!initData || !initData.manga) {
                throw new Error("未找到该漫画详情数据（Swarm 页面可能已变更或作品已下架）");
            }

            const m = initData.manga;
            const title = this.cleanRscStr(m.title) || slug;
            const rawCover = (Array.isArray(m.covers) && m.covers.length > 0 ? m.covers[0] : null) || m.cover || "";
            const cover = this.coverUrl(rawCover);

            const authors = [];
            if (Array.isArray(m.authors)) {
                for (const a of m.authors) {
                    const s = this.cleanRscStr(a);
                    if (s && authors.indexOf(s) === -1) authors.push(s);
                }
            }
            const singleAuthor = this.cleanRscStr(m.author);
            if (singleAuthor && authors.indexOf(singleAuthor) === -1) authors.push(singleAuthor);

            const artists = [];
            if (Array.isArray(m.artists)) {
                for (const a of m.artists) {
                    const s = this.cleanRscStr(a);
                    if (s && artists.indexOf(s) === -1) artists.push(s);
                }
            }
            const singleArtist = this.cleanRscStr(m.artist);
            if (singleArtist && artists.indexOf(singleArtist) === -1) artists.push(singleArtist);

            const genres = [];
            const mType = this.cleanRscStr(m.type);
            if (mType) genres.push(mType);
            for (const key of ["genres", "tags"]) {
                if (Array.isArray(m[key])) {
                    for (const g of m[key]) {
                        const s = this.cleanRscStr(g);
                        if (s && genres.indexOf(s) === -1) genres.push(s);
                    }
                }
            }

            const statusRaw = this.cleanRscStr(m.status).toLowerCase();
            const statusMap = {
                ongoing: "连载中",
                completed: "已完结",
                hiatus: "休刊中",
                cancelled: "已腰斩",
                discontinued: "已停更",
            };
            const statusZh = statusMap[statusRaw] || this.cleanRscStr(m.status);

            const tags = {};
            if (authors.length) tags["作者"] = authors;
            if (artists.length && artists.join(",") !== authors.join(",")) tags["作画"] = artists;
            if (genres.length) tags["题材"] = genres.slice(0, 25);
            if (statusZh) tags["状态"] = [statusZh];
            if (Array.isArray(m.available_langs) && m.available_langs.length) {
                const lgs = m.available_langs.map(x => this.cleanRscStr(x)).filter(Boolean);
                if (lgs.length) tags["语种"] = lgs;
            }

            let description = this.resolveRscRef(m.description, rscBody).trim();
            if (Array.isArray(m.alt_titles)) {
                const alts = m.alt_titles.map(x => this.cleanRscStr(x)).filter(x => x && x !== title);
                if (alts.length) {
                    description = (description ? description + "\n\n" : "") + "别名：" + alts.join(" / ");
                }
            }

            const chapters = this.buildChaptersMap(initData.chapters);
            if (Object.keys(chapters).length === 0) {
                if (this.langPref() === "zh") {
                    throw new Error("该作品暂无中文章节，可在源设置中将「章节语种策略」切换为「优先中文」或「全部语种」");
                }
                throw new Error("暂无可用章节");
            }

            const updateTime = this.cleanRscStr(m.last_updated).slice(0, 10);

            return new ComicDetails({
                title: title,
                subtitle: authors.join(", "),
                cover: cover,
                description: description,
                tags: tags,
                chapters: chapters,
                updateTime: updateTime,
                url: this.HOST + "/comic/" + slug,
            });
        },

        loadEp: async (comicId, epId) => {
            const slug = this.extractSlug(comicId);
            const rawEp = String(epId || "").trim();
            if (!rawEp) throw new Error("无效的 Swarm 章节 ID");

            const atIdx = rawEp.indexOf("@");
            const idsPart = atIdx > 0 ? rawEp.slice(0, atIdx) : rawEp;
            const chNum = atIdx > 0 ? rawEp.slice(atIdx + 1) : "1";
            const candidateIds = idsPart.split("|").map(s => s.trim()).filter(Boolean);
            if (!candidateIds.length) throw new Error("章节 ID 解析为空: " + rawEp);

            const refererUrl = this.HOST + "/comic/" + encodeURIComponent(slug) + "/chapter/" + encodeURIComponent(chNum);
            let lastErr = null;

            for (const cid of candidateIds) {
                const encrypted = this.encryptPagePayload(cid);
                const postBody = JSON.stringify({ payload: encrypted });
                const res = await Network.post(
                    this.HOST + "/api/sp",
                    this.headers(refererUrl, {
                        "Content-Type": "application/json",
                        "Origin": this.HOST,
                    }),
                    postBody
                );
                if (res.status !== 200) {
                    lastErr = new Error(__wbHttpErr(res));
                    continue;
                }
                let parsed;
                try {
                    parsed = JSON.parse(res.body);
                } catch (e) {
                    lastErr = new Error("Swarm 章节图片接口返回 JSON 解析失败");
                    continue;
                }
                const imgs = Array.isArray(parsed?.chapter?.data) ? parsed.chapter.data : [];
                const validImgs = imgs
                    .map(u => String(u || "").trim())
                    .filter(u => /^https?:\/\//i.test(u) && !u.endsWith("/noah/fall.png"));
                if (validImgs.length > 0) {
                    return { images: validImgs };
                }
                lastErr = new Error("该上传源暂未收录有效章节图片（源站返回占位图）");
            }

            throw (lastErr || new Error("无法获取 Swarm 章节图片列表"));
        },

        onImageLoad: (url, comicId, epId) => ({
            headers: {
                "User-Agent": this.UA,
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                "Referer": this.HOST + "/",
            },
        }),

        onThumbnailLoad: (url) => ({
            headers: {
                "User-Agent": this.UA,
                "Referer": this.HOST + "/",
            },
        }),

        link: {
            domains: ["swarm.ws"],
            linkToId: (url) => {
                const m = String(url || "").match(/\/comic\/([^/?#]+)/i);
                return m ? m[1] : null;
            },
        },
    };
}
