/**
 * 花火漫画 (web.hanabimanga.com) Venera 漫画源
 * 版本: 1.0.0
 * 协议对齐 Keiyoushi HanabiManga.kt：
 *   - H5 官网: https://web.hanabimanga.com/zh-CN
 *   - Supabase 接口: https://uhkvqrxmcapgtpspglrp.moedot.net
 *   - 免登录内置匿名 JWT + 客户端 HMAC-SHA256 v2 签名直连请求 /functions/v1/sd-image-url
 *   - 图床 cdn.hanabimanga.top 国内直连免盾直出 800×1200 高锐度 WebP
 *   - 支持可选官网邮箱账号密码登录与分块乱序图自动还原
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

    if (body.indexOf("ANON_QUOTA_EXCEEDED") !== -1) {
        return "未登录访客今日免费阅读额度已满，可登录官网账号或稍后再试（HTTP " + (status || 429) + "）" + suffix;
    }
    if (body.indexOf("FREE_QUOTA_EXCEEDED") !== -1) {
        return "今日 AI 超分辨率阅读额度已用完，请在漫画源设置中关闭「AI 超分辨率」后重试" + suffix;
    }
    if (body.indexOf("TOO_MANY_PAGES") !== -1) {
        return "单次请求页数超出源站限制，请刷新重试" + suffix;
    }
    if (status === 429) {
        return "未登录访客今日免费阅读额度已满，或当前网络请求过于频繁，可登录官网账号或稍后再试（HTTP 429）" + suffix;
    }
    if (status === 401) {
        return "访问凭证已过期或该章节需登录官网账号后阅读，请刷新重试或在账号设置中登录花火漫画账号（HTTP 401）" + suffix;
    }
    if (isCfChallenge && (status === 403 || status === 503)) {
        return "触发网站 Cloudflare 人机验证拦截（并非需要登录账号）：请切换网络节点后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被源站拒绝（HTTP 403）：可能是当前节点受限或触发防爬拦截，建议切换国内直连或更换节点" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在源站不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status >= 500) {
        return "源站服务器暂时故障或维护中（HTTP " + status + "），并非软件问题，请稍后重试" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到花火漫画服务器，请检查网络或代理设置" + suffix;
    }
    return "请求花火漫画失败（HTTP " + status + "），请稍后重试" + suffix;
}

// ---------- 纯 JS AES-256-CTR + ChaCha8 瓦片乱序种子还原辅助 ----------
const __HANABI_SBOX = new Uint8Array([
    0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
    0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
    0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
    0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
    0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
    0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
    0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
    0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
    0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
    0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
    0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
    0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
    0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
    0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
    0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
    0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16
]);

function __aes256ExpandKey(key32) {
    const w = new Uint8Array(240);
    w.set(key32);
    let rcon = 1;
    const temp = new Uint8Array(4);
    for (let i = 32; i < 240; i += 4) {
        temp[0] = w[i - 4]; temp[1] = w[i - 3]; temp[2] = w[i - 2]; temp[3] = w[i - 1];
        if (i % 32 === 0) {
            const t = temp[0];
            temp[0] = __HANABI_SBOX[temp[1]] ^ rcon;
            temp[1] = __HANABI_SBOX[temp[2]];
            temp[2] = __HANABI_SBOX[temp[3]];
            temp[3] = __HANABI_SBOX[t];
            rcon = (rcon << 1) ^ ((rcon & 0x80) ? 0x1b : 0);
        } else if (i % 32 === 16) {
            temp[0] = __HANABI_SBOX[temp[0]];
            temp[1] = __HANABI_SBOX[temp[1]];
            temp[2] = __HANABI_SBOX[temp[2]];
            temp[3] = __HANABI_SBOX[temp[3]];
        }
        w[i] = w[i - 32] ^ temp[0];
        w[i + 1] = w[i - 31] ^ temp[1];
        w[i + 2] = w[i - 30] ^ temp[2];
        w[i + 3] = w[i - 29] ^ temp[3];
    }
    return w;
}

function __xtime(a) {
    return ((a << 1) ^ ((a & 0x80) ? 0x1b : 0)) & 0xff;
}

function __aes256EncryptBlock(block16, rk) {
    const s = new Uint8Array(16);
    for (let i = 0; i < 16; i++) s[i] = block16[i] ^ rk[i];
    const tmp = new Uint8Array(16);
    for (let round = 1; round <= 14; round++) {
        for (let i = 0; i < 16; i++) tmp[i] = __HANABI_SBOX[s[i]];
        s[0] = tmp[0]; s[4] = tmp[4]; s[8] = tmp[8]; s[12] = tmp[12];
        s[1] = tmp[5]; s[5] = tmp[9]; s[9] = tmp[13]; s[13] = tmp[1];
        s[2] = tmp[10]; s[6] = tmp[14]; s[10] = tmp[2]; s[14] = tmp[6];
        s[3] = tmp[15]; s[7] = tmp[3]; s[11] = tmp[7]; s[15] = tmp[11];
        if (round < 14) {
            for (let c = 0; c < 16; c += 4) {
                const a0 = s[c], a1 = s[c + 1], a2 = s[c + 2], a3 = s[c + 3];
                const t = a0 ^ a1 ^ a2 ^ a3;
                s[c] = a0 ^ t ^ __xtime(a0 ^ a1);
                s[c + 1] = a1 ^ t ^ __xtime(a1 ^ a2);
                s[c + 2] = a2 ^ t ^ __xtime(a2 ^ a3);
                s[c + 3] = a3 ^ t ^ __xtime(a3 ^ a0);
            }
        }
        const off = round * 16;
        for (let i = 0; i < 16; i++) s[i] ^= rk[off + i];
    }
    return s;
}

function __decryptScrambleTicket(staticKeyBytes, ticketBytes, nonceBytes) {
    if (nonceBytes.length !== 12 || ticketBytes.length < 17) {
        throw new Error("图片分块还原票据格式异常");
    }
    const ctLen = ticketBytes.length - 16;
    const rk = __aes256ExpandKey(staticKeyBytes);
    const plain = new Uint8Array(ctLen);
    const counterBlock = new Uint8Array(16);
    counterBlock.set(nonceBytes, 0);
    let counter = 2;
    for (let off = 0; off < ctLen; off += 16) {
        counterBlock[12] = (counter >>> 24) & 0xff;
        counterBlock[13] = (counter >>> 16) & 0xff;
        counterBlock[14] = (counter >>> 8) & 0xff;
        counterBlock[15] = counter & 0xff;
        counter++;
        const ks = __aes256EncryptBlock(counterBlock, rk);
        const n = Math.min(16, ctLen - off);
        for (let i = 0; i < n; i++) plain[off + i] = ticketBytes[off + i] ^ ks[i];
    }
    let ascii = "";
    for (let i = 0; i < plain.length; i++) ascii += String.fromCharCode(plain[i]);
    return ascii;
}

function __rotl32(v, c) {
    return ((v << c) | (v >>> (32 - c))) >>> 0;
}

function __chachaQuarter(x, a, b, c, d) {
    x[a] = (x[a] + x[b]) >>> 0; x[d] = __rotl32(x[d] ^ x[a], 16);
    x[c] = (x[c] + x[d]) >>> 0; x[b] = __rotl32(x[b] ^ x[c], 12);
    x[a] = (x[a] + x[b]) >>> 0; x[d] = __rotl32(x[d] ^ x[a], 8);
    x[c] = (x[c] + x[d]) >>> 0; x[b] = __rotl32(x[b] ^ x[c], 7);
}

function __computeDestFromSource(seedSha256Bytes, tileCount) {
    const base = new Uint32Array(16);
    base[0] = 0x61707865; base[1] = 0x3320646e; base[2] = 0x79622d32; base[3] = 0x6b206574;
    for (let i = 0; i < 8; i++) {
        const o = i * 4;
        base[4 + i] = (seedSha256Bytes[o] | (seedSha256Bytes[o + 1] << 8) | (seedSha256Bytes[o + 2] << 16) | (seedSha256Bytes[o + 3] << 24)) >>> 0;
    }
    let counterLo = 0, counterHi = 0, blockPos = 16;
    const block = new Uint32Array(16);
    const nextU32 = () => {
        if (blockPos === 16) {
            const state = new Uint32Array(base);
            state[12] = counterLo >>> 0;
            state[13] = counterHi >>> 0;
            const x = new Uint32Array(state);
            for (let r = 0; r < 4; r++) {
                __chachaQuarter(x, 0, 4, 8, 12);
                __chachaQuarter(x, 1, 5, 9, 13);
                __chachaQuarter(x, 2, 6, 10, 14);
                __chachaQuarter(x, 3, 7, 11, 15);
                __chachaQuarter(x, 0, 5, 10, 15);
                __chachaQuarter(x, 1, 6, 11, 12);
                __chachaQuarter(x, 2, 7, 8, 13);
                __chachaQuarter(x, 3, 4, 9, 14);
            }
            for (let i = 0; i < 16; i++) block[i] = (x[i] + state[i]) >>> 0;
            counterLo = (counterLo + 1) >>> 0;
            if (counterLo === 0) counterHi = (counterHi + 1) >>> 0;
            blockPos = 0;
        }
        return block[blockPos++];
    };
    const arr = new Array(tileCount);
    for (let i = 0; i < tileCount; i++) arr[i] = i;
    for (let len = tileCount; len >= 2; len--) {
        const j = nextU32() % len;
        const i = len - 1;
        const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    const d2s = new Array(tileCount);
    for (let src = 0; src < tileCount; src++) d2s[arr[src]] = src;
    return d2s;
}

class HanabiManga extends ComicSource {
    name = "花火漫画";

    key = "hanabimanga";

    version = "1.0.4";

    minAppVersion = "1.4.0";

    tags = ["A级", "日漫", "中文", "仅国内"];

    url = "https://yujunluo.github.io/venera-sources/hanabimanga.js";

    WEB_URL = "https://web.hanabimanga.com/zh-CN";

    API_URL = "https://uhkvqrxmcapgtpspglrp.moedot.net";

    ANONYMOUS_TOKEN = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVoa3ZxcnhtY2FwZ3Rwc3BnbHJwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjM5NjgzMjksImV4cCI6MjA3OTU0NDMyOX0.uuHr888lp14ObW5eWowJrHPJGgQf3sF2l7NPmFN84g4";

    COMIC_SELECT = "id,title,summary,cover_url,release_date,is_finished,authors,region,latest_chapter_title,tags(id,name),categories(id,name)";

    PAGE_SIZE = 20;

    MAX_PAGES_PER_REQ = 30;

    KEY_ID = "android-2050499-release-1";

    NATIVE_SECRET_HEX = "8c7856eb875e0a5150f61bda309f21c78c855590b132186a2216dda5d2949727";

    CERT_FP = "13a8c9fbdaf19115f39b48dc0f3a7c99568ebb0c91ba1a71218c76f53f7877a8";

    SCRAMBLE_KEY_HEX = "bbbd0365d81d8dafda24f7f8d0c16974eaad26faf3610152af92f4571f6dcf45";

    UA = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

    _signingKey = null;

    _signedClientDisabled = false;

    _chapterMeta = new Map();

    settings = {
        popular_order: {
            title: "热门榜单默认排序",
            type: "select",
            options: [
                { value: "popularity_daily.desc.nullslast", text: "日榜" },
                { value: "popularity_weekly.desc.nullslast", text: "周榜" },
                { value: "popularity_monthly.desc.nullslast", text: "月榜" },
                { value: "rating_average.desc.nullslast", text: "评分最高" },
                { value: "rating_count.desc.nullslast", text: "总人气" },
            ],
            default: "popularity_daily.desc.nullslast",
        },
        ai_sr: {
            title: "AI 超分辨率画质（非 VIP 每日限 5 话，建议关闭）",
            type: "switch",
            default: false,
        },
    };

    account = {
        login: async (account, pwd) => {
            const email = String(account || "").trim();
            const password = String(pwd || "");
            if (!email || !password) {
                throw new Error("请输入花火漫画注册邮箱与登录密码");
            }
            const res = await Network.post(
                `${this.API_URL}/auth/v1/token?grant_type=password`,
                {
                    "User-Agent": this.UA,
                    "apikey": this.ANONYMOUS_TOKEN,
                    "Content-Type": "application/json",
                },
                JSON.stringify({
                    email: email,
                    password: password,
                    gotrue_meta_security: {},
                })
            );
            if (res.status === 400 || res.status === 401) {
                throw new Error("登录失败：邮箱或密码错误，请确认已在花火漫画官网注册");
            }
            if (res.status < 200 || res.status >= 300) {
                throw new Error(__wbHttpErr(res, "登录接口响应异常"));
            }
            const data = JSON.parse(res.body);
            if (!data || !data.access_token) {
                throw new Error("登录失败：未获取到有效登录凭证");
            }
            this.saveSession(data);
            return "ok";
        },
        loginWithWebview: {
            url: "https://web.hanabimanga.com/zh-CN",
            checkStatus: (url, title) => {
                const synced = this._syncFromLocalStorage();
                if (synced && synced.access_token) return true;
                const u = String(url || "");
                return u.indexOf("web.hanabimanga.com") !== -1 &&
                    (u.indexOf("access_token=") !== -1 || u.indexOf("/auth/callback") !== -1);
            },
            onLoginSuccess: () => {
                this._syncFromLocalStorage();
            },
        },
        logout: () => {
            this.deleteData("auth_session");
            this.deleteData("_localStorage");
            this.deleteData("_cookies");
            try {
                Network.deleteCookies("https://web.hanabimanga.com");
            } catch (_) {}
        },
        registerWebsite: "https://web.hanabimanga.com/zh-CN",
    };

    saveSession(json) {
        if (!json || typeof json !== "object" || !json.access_token) return null;
        let expiresAt = 0;
        if (json.expires_at != null && Number(json.expires_at) > 0) {
            const rawExp = Number(json.expires_at);
            expiresAt = rawExp > 1e12 ? rawExp : rawExp * 1000;
        } else {
            expiresAt = Date.now() + Number(json.expires_in || 3600) * 1000;
        }
        const sess = {
            access_token: String(json.access_token || ""),
            refresh_token: String(json.refresh_token || ""),
            expires_at: expiresAt,
        };
        this.saveData("auth_session", sess);
        return sess;
    }

    _extractSupabaseSessionObj(rawVal) {
        if (!rawVal) return null;
        let parsed = rawVal;
        if (typeof rawVal === "string") {
            const trimmed = rawVal.trim();
            if (!trimmed) return null;
            try {
                parsed = JSON.parse(trimmed);
            } catch (_) {
                return null;
            }
        }
        if (!parsed || typeof parsed !== "object") return null;
        const cand = (parsed.access_token && parsed) ||
            (parsed.currentSession && typeof parsed.currentSession === "object" && parsed.currentSession.access_token && parsed.currentSession) ||
            (parsed.session && typeof parsed.session === "object" && parsed.session.access_token && parsed.session) ||
            (Array.isArray(parsed) && parsed[0] && parsed[0].access_token && parsed[0]) ||
            null;
        if (!cand || !cand.access_token) return null;
        return cand;
    }

    _syncFromLocalStorage() {
        const ls = this.loadData("_localStorage");
        if (!ls || typeof ls !== "object") return null;
        const orderedKeys = [];
        if (Object.prototype.hasOwnProperty.call(ls, "sb-uhkvqrxmcapgtpspglrp-auth-token")) {
            orderedKeys.push("sb-uhkvqrxmcapgtpspglrp-auth-token");
        }
        for (const k of Object.keys(ls)) {
            if (k !== "sb-uhkvqrxmcapgtpspglrp-auth-token" && /^sb-.*-auth-token$/i.test(k)) {
                orderedKeys.push(k);
            }
        }
        for (const k of Object.keys(ls)) {
            if (orderedKeys.indexOf(k) === -1 && /auth-token/i.test(k)) {
                orderedKeys.push(k);
            }
        }
        const cur = this.loadData("auth_session");
        for (const k of orderedKeys) {
            const cand = this._extractSupabaseSessionObj(ls[k]);
            if (!cand) continue;
            const candExp = cand.expires_at != null && Number(cand.expires_at) > 0
                ? (Number(cand.expires_at) > 1e12 ? Number(cand.expires_at) : Number(cand.expires_at) * 1000)
                : 0;
            // 若已有更新的 auth_session（例如刚通过 refresh_token 刷新过），不要被旧的 _localStorage 覆盖倒退
            if (cur && cur.access_token && cur.expires_at && candExp > 0 && Number(cur.expires_at) > candExp) {
                return cur;
            }
            return this.saveSession(cand);
        }
        return null;
    }

    hasUserSession() {
        const sess = this.loadData("auth_session");
        if (sess && typeof sess === "object" && sess.access_token) return true;
        const synced = this._syncFromLocalStorage();
        if (synced && synced.access_token) return true;
        const acc = this.loadData("account");
        return Array.isArray(acc) && !!acc[0] && !!acc[1];
    }

    async _tryPasswordReLogin() {
        const acc = this.loadData("account");
        if (!Array.isArray(acc) || !acc[0] || !acc[1]) return null;
        try {
            await this.account.login(acc[0], acc[1]);
            const next = this.loadData("auth_session");
            if (next && next.access_token) return next.access_token;
        } catch (_) {}
        return null;
    }

    async getBearerToken(forceRefresh) {
        let sess = this.loadData("auth_session");
        if (!sess || typeof sess !== "object" || !sess.access_token) {
            sess = this._syncFromLocalStorage();
        }
        if (!sess || typeof sess !== "object" || !sess.access_token) {
            const relogTok = await this._tryPasswordReLogin();
            return relogTok || this.ANONYMOUS_TOKEN;
        }
        if (!forceRefresh && sess.expires_at && Date.now() < Number(sess.expires_at) - 60000) {
            return sess.access_token;
        }

        // 若用户在内置网页重新登录产生了更新的 _localStorage 会话，优先采用
        const lsSess = this._syncFromLocalStorage();
        if (lsSess && lsSess.access_token && lsSess.access_token !== sess.access_token) {
            sess = lsSess;
            if (!forceRefresh && sess.expires_at && Date.now() < Number(sess.expires_at) - 60000) {
                return sess.access_token;
            }
        }

        if (!sess.refresh_token) {
            const relogTok = await this._tryPasswordReLogin();
            if (relogTok) return relogTok;
            if (!forceRefresh && sess.expires_at && Date.now() < Number(sess.expires_at)) {
                return sess.access_token;
            }
            this.deleteData("auth_session");
            return this.ANONYMOUS_TOKEN;
        }

        let tokenTrulyInvalid = false;
        try {
            const res = await Network.post(
                `${this.API_URL}/auth/v1/token?grant_type=refresh_token`,
                {
                    "User-Agent": this.UA,
                    "apikey": this.ANONYMOUS_TOKEN,
                    "Content-Type": "application/json",
                },
                JSON.stringify({ refresh_token: sess.refresh_token })
            );
            if (res.status >= 200 && res.status < 300) {
                const data = JSON.parse(res.body);
                if (data && data.access_token) {
                    this.saveSession(data);
                    return data.access_token;
                }
            } else if (res.status === 400 || res.status === 401 || res.status === 403) {
                const bodyStr = typeof res.body === "string" ? res.body : "";
                if (res.status === 401 ||
                    bodyStr.indexOf("invalid_grant") !== -1 ||
                    bodyStr.indexOf("refresh_token") !== -1 ||
                    bodyStr.indexOf("Already Used") !== -1 ||
                    bodyStr.indexOf("Invalid Refresh Token") !== -1) {
                    tokenTrulyInvalid = true;
                }
            }
        } catch (_) {
            // 网络超时或偶发抖动时绝不删除 auth_session，保留以便下次请求继续刷新
        }

        if (tokenTrulyInvalid) {
            const relogTok = await this._tryPasswordReLogin();
            if (relogTok) return relogTok;
            this.deleteData("auth_session");
            this.deleteData("_localStorage");
            return this.ANONYMOUS_TOKEN;
        }

        // 临时网络波动/5xx 失败：不删 auth_session；若原 access_token 尚未硬过期则继续沿用，否则单次退回匿名凭证
        if (!forceRefresh && sess.expires_at && Date.now() < Number(sess.expires_at)) {
            return sess.access_token;
        }
        return this.ANONYMOUS_TOKEN;
    }

    hexToBytes(hex) {
        const clean = String(hex || "").trim();
        const out = new Uint8Array(clean.length / 2);
        for (let i = 0; i < out.length; i++) {
            out[i] = parseInt(clean.substr(i * 2, 2), 16);
        }
        return out;
    }

    getSigningKey() {
        if (!this._signingKey) {
            const secretBuf = this.hexToBytes(this.NATIVE_SECRET_HEX).buffer;
            const msgBuf = Convert.encodeUtf8(`xfmanga/reader/v2|${this.CERT_FP}`);
            this._signingKey = Convert.hmac(secretBuf, msgBuf, "sha256");
        }
        return this._signingKey;
    }

    async apiHeaders(useUserToken, forceRefresh) {
        const token = useUserToken ? await this.getBearerToken(!!forceRefresh) : this.ANONYMOUS_TOKEN;
        return {
            "User-Agent": this.UA,
            "Accept": "application/json",
            "Content-Type": "application/json",
            "apikey": this.ANONYMOUS_TOKEN,
            "Authorization": `Bearer ${token}`,
        };
    }

    async apiGet(pathAndQuery) {
        const useUser = this.hasUserSession();
        let hdrs = await this.apiHeaders(useUser, false);
        let res = await Network.get(`${this.API_URL}${pathAndQuery}`, hdrs);
        if (res.status === 401 && useUser) {
            hdrs = await this.apiHeaders(true, true);
            res = await Network.get(`${this.API_URL}${pathAndQuery}`, hdrs);
            if (res.status === 401) {
                hdrs = await this.apiHeaders(false, false);
                res = await Network.get(`${this.API_URL}${pathAndQuery}`, hdrs);
            }
        }
        if (res.status < 200 || res.status >= 300) {
            throw new Error(__wbHttpErr(res));
        }
        try {
            return JSON.parse(res.body);
        } catch (_) {
            throw new Error("花火漫画接口返回数据格式异常，请稍后重试");
        }
    }

    async apiPost(pathAndQuery, payloadObj, useUserToken) {
        const wantUser = (useUserToken !== undefined ? !!useUserToken : false) || this.hasUserSession();
        let hdrs = await this.apiHeaders(wantUser, false);
        let res = await Network.post(`${this.API_URL}${pathAndQuery}`, hdrs, JSON.stringify(payloadObj));
        if (res.status === 401 && wantUser) {
            hdrs = await this.apiHeaders(true, true);
            res = await Network.post(`${this.API_URL}${pathAndQuery}`, hdrs, JSON.stringify(payloadObj));
            if (res.status === 401 && !useUserToken) {
                hdrs = await this.apiHeaders(false, false);
                res = await Network.post(`${this.API_URL}${pathAndQuery}`, hdrs, JSON.stringify(payloadObj));
            }
        }
        if (res.status < 200 || res.status >= 300) {
            throw new Error(__wbHttpErr(res));
        }
        try {
            return JSON.parse(res.body);
        } catch (_) {
            throw new Error("花火漫画接口返回数据格式异常，请稍后重试");
        }
    }

    fixUrl(u) {
        const s = String(u == null ? "" : u).trim();
        if (!s) return "";
        if (/^https?:\/\//i.test(s)) return s;
        if (s.startsWith("//")) return "https:" + s;
        if (s.startsWith("/")) return "https://web.hanabimanga.com" + s;
        return "https://" + s;
    }

    cleanId(v) {
        const s = String(v == null ? "" : v).trim();
        const m = s.match(/(\d+)/);
        if (!m) throw new Error("无效的花火漫画 ID: " + s);
        return m[1];
    }

    regionLabel(r) {
        if (r === "jp") return "日漫";
        if (r === "kr") return "韩漫";
        if (r === "us") return "美漫";
        return "";
    }

    parseComic(item) {
        if (!item || typeof item !== "object" || item.id == null) return null;
        const id = String(item.id);
        const title = String(item.title || "").trim();
        if (!title) return null;
        const cover = this.fixUrl(item.cover_url || item.poster_url || "");
        const authors = Array.isArray(item.authors)
            ? item.authors.map(a => String(a || "").trim()).filter(Boolean).join("，")
            : "";
        const tags = [];
        if (item.categories && typeof item.categories.name === "string" && item.categories.name.trim()) {
            tags.push(item.categories.name.trim());
        }
        const reg = this.regionLabel(item.region);
        if (reg && !tags.includes(reg)) tags.push(reg);
        if (Array.isArray(item.tags)) {
            for (const t of item.tags) {
                const nm = t && typeof t.name === "string" ? t.name.trim() : "";
                if (nm && !tags.includes(nm) && tags.length < 6) tags.push(nm);
            }
        }
        if (item.is_finished === true && !tags.includes("已完结")) tags.push("已完结");
        const latest = String(item.latest_chapter_title || "").trim();
        return new Comic({
            id: id,
            title: title,
            subTitle: authors || latest,
            cover: cover,
            tags: tags,
            description: latest ? `更新至：${latest}` : String(item.summary || "").trim(),
        });
    }

    parseComicList(arr) {
        if (!Array.isArray(arr)) return [];
        const out = [];
        const seen = new Set();
        for (const it of arr) {
            const c = this.parseComic(it);
            if (c && !seen.has(c.id)) {
                seen.add(c.id);
                out.push(c);
            }
        }
        return out;
    }

    async loadComicsByOrder(order, page, extraFilters) {
        const p = Math.max(1, Number(page) || 1);
        const offset = (p - 1) * this.PAGE_SIZE;
        let qs = `/rest/v1/comics?select=${encodeURIComponent(this.COMIC_SELECT)}&order=${encodeURIComponent(order)}&offset=${offset}&limit=${this.PAGE_SIZE}`;
        if (extraFilters) qs += extraFilters;
        const list = await this.apiGet(qs);
        const comics = this.parseComicList(list);
        return {
            comics: comics,
            maxPage: comics.length >= this.PAGE_SIZE ? p + 1 : p,
        };
    }

    explore = [
        {
            title: "热门漫画",
            type: "multiPageComicList",
            load: async (page) => {
                const order = this.loadSetting("popular_order") || "popularity_daily.desc.nullslast";
                return await this.loadComicsByOrder(order, page, "");
            },
        },
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.loadComicsByOrder("updated_at.desc.nullslast", page, "");
            },
        },
        {
            title: "最新上架",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.loadComicsByOrder("created_at.desc.nullslast", page, "");
            },
        },
    ];

    category = {
        title: "花火漫画",
        parts: [
            {
                name: "题材分类",
                type: "fixed",
                itemType: "category",
                categories: [
                    "全部", "推理", "后宫", "科幻", "百合", "恐怖", "恋爱", "音乐", "校园",
                    "穿越", "战斗", "运动", "武侠", "奇幻", "惊悚", "搞笑", "日常", "悬疑",
                    "冒险", "历史", "乙女", "美食", "职场", "玄幻", "机战", "魔幻", "伪娘",
                ],
                categoryParams: [
                    "all", "1", "2", "3", "4", "5", "6", "7", "8",
                    "9", "10", "11", "12", "13", "14", "15", "16", "17",
                    "18", "19", "20", "21", "22", "23", "24", "26", "27",
                ],
            },
        ],
        enableRankingPage: true,
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            // 选项形如「值-显示名」，接口只接受 `-` 之前的排序/分区/状态值
            const optVal = (v, fallback) => {
                const key = String(v == null ? "" : v).split("-")[0];
                return key || fallback;
            };
            const catId = param != null ? String(param).trim() : "all";
            const order = optVal(options && options[0], "updated_at.desc.nullslast");
            const region = optVal(options && options[1], "all");
            const finished = optVal(options && options[2], "all");
            let extra = "";
            if (catId && catId !== "all") {
                extra += `&category_id=eq.${encodeURIComponent(catId)}`;
            }
            if (region && region !== "all") {
                extra += `&region=eq.${encodeURIComponent(region)}`;
            }
            if (finished === "true" || finished === "false") {
                extra += `&is_finished=eq.${finished}`;
            }
            return await this.loadComicsByOrder(order, page, extra);
        },
        optionList: [
            {
                options: [
                    "updated_at.desc.nullslast-最近更新",
                    "popularity_daily.desc.nullslast-日榜人气",
                    "rating_average.desc.nullslast-评分最高",
                    "created_at.desc.nullslast-最新上架",
                    "id.asc.nullslast-默认排序",
                ],
            },
            {
                options: [
                    "all-全部分区",
                    "jp-日漫",
                    "kr-韩漫",
                    "us-美漫",
                    "others-其他",
                ],
            },
            {
                options: [
                    "all-全部状态",
                    "false-连载中",
                    "true-已完结",
                ],
            },
        ],
        ranking: {
            options: [
                "popularity_daily.desc.nullslast-日榜",
                "popularity_weekly.desc.nullslast-周榜",
                "popularity_monthly.desc.nullslast-月榜",
                "rating_average.desc.nullslast-评分榜",
                "rating_count.desc.nullslast-总人气榜",
            ],
            load: async (option, page) => {
                const order = String(option || "popularity_daily.desc.nullslast").split("-")[0] || "popularity_daily.desc.nullslast";
                return await this.loadComicsByOrder(order, page, "");
            },
        },
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = Math.max(1, Number(page) || 1);
            const list = await this.apiPost(
                "/rest/v1/rpc/search_comics_pgroonga",
                {
                    search_term: kw,
                    items_per_page: String(this.PAGE_SIZE),
                    page_number: String(p),
                },
                false
            );
            const comics = this.parseComicList(list);
            return {
                comics: comics,
                maxPage: comics.length >= this.PAGE_SIZE ? p + 1 : p,
            };
        },
        optionList: [],
    };

    parseFunctionError(res) {
        const raw = typeof res.body === "string" ? res.body : "";
        let code = "";
        let msg = "";
        try {
            const j = JSON.parse(raw);
            code = String(j.code || "");
            msg = String(j.message || j.error || "");
        } catch (_) {}
        if (code === "ANON_QUOTA_EXCEEDED") {
            return { code, message: "未登录访客今日免费阅读额度已满，可登录官网账号或稍后再试" };
        }
        if (code === "FREE_QUOTA_EXCEEDED") {
            return { code, message: "今日 AI 超分辨率额度已用完，请在漫画源设置中关闭「AI 超分辨率」后重试" };
        }
        if (code === "TOO_MANY_PAGES") {
            return { code, message: "单次请求页数超出源站限制，请刷新重试" };
        }
        return {
            code,
            message: __wbHttpErr(res, msg || undefined),
        };
    }

    async postImageUrl(ep, payloadOrFactory) {
        const sendOnce = async (forceRefresh) => {
            const token = await this.getBearerToken(forceRefresh);
            const payload = typeof payloadOrFactory === "function"
                ? payloadOrFactory()
                : payloadOrFactory;
            return await Network.post(
                `${this.API_URL}/functions/v1/${ep}-image-url`,
                {
                    "User-Agent": this.UA,
                    "Accept": "application/json",
                    "Content-Type": "application/json",
                    "apikey": this.ANONYMOUS_TOKEN,
                    "Authorization": `Bearer ${token}`,
                },
                JSON.stringify(payload)
            );
        };
        let res = await sendOnce(false);
        if (res.status === 401 && this.hasUserSession()) {
            res = await sendOnce(true);
        }
        return res;
    }

    buildScrambleFragment(scrambleInfo) {
        if (!scrambleInfo || typeof scrambleInfo !== "object") return "";
        const { ticket, nonce, cols, rows } = scrambleInfo;
        const c = Number(cols || 0);
        const r = Number(rows || 0);
        if (!ticket || !nonce || c <= 0 || r <= 0) return "";
        const staticKey = this.hexToBytes(this.SCRAMBLE_KEY_HEX);
        const ticketBytes = new Uint8Array(Convert.decodeBase64(String(ticket)));
        const nonceBytes = new Uint8Array(Convert.decodeBase64(String(nonce)));
        const seedAscii = __decryptScrambleTicket(staticKey, ticketBytes, nonceBytes);
        const seedSha = new Uint8Array(Convert.sha256(Convert.encodeUtf8(seedAscii)));
        const perm = __computeDestFromSource(seedSha, c * r);
        return `#hanabi_scramble=${c},${r},${perm.join(",")}`;
    }

    extractUrlsFromResult(data) {
        if (!data || !Array.isArray(data.urls)) return [];
        const frag = this.buildScrambleFragment(data.scrambleInfo);
        const out = [];
        for (const item of data.urls) {
            const u = item && typeof item.url === "string" ? item.url.trim() : "";
            if (u) out.push(this.fixUrl(u) + frag);
        }
        return out;
    }

    async fetchSignedPages(comicId, chapterId, pages, ep) {
        const out = [];
        for (let i = 0; i < pages.length; i += this.MAX_PAGES_PER_REQ) {
            const chunk = pages.slice(i, i + this.MAX_PAGES_PER_REQ);
            const buildPayload = () => {
                const ts = Math.floor(Date.now() / 1000);
                const canonical = `v2|scope=reader|ep=${ep}|key_id=${this.KEY_ID}|comic_id=${comicId}|chapter_id=${chapterId}|pages=${chunk.join(",")}|timestamp=${ts}`;
                const sig = Convert.hmacString(this.getSigningKey(), Convert.encodeUtf8(canonical), "sha256");
                return {
                    comic_id: comicId,
                    chapter_id: String(chapterId),
                    pages: chunk,
                    timestamp: ts,
                    signature: sig,
                    key_id: this.KEY_ID,
                };
            };
            const res = await this.postImageUrl(ep, buildPayload);
            if (res.status === 401) {
                throw new Error("该章节需登录后阅读，请在漫画源账号设置中登录花火漫画官网账号（HTTP 401）");
            }
            if (res.status < 200 || res.status >= 300) {
                const errInfo = this.parseFunctionError(res);
                if (errInfo.code === "CLIENT_SIGNATURE_RETIRED" || errInfo.code === "CLIENT_VERIFY_FAILED") {
                    const e = new Error(errInfo.message);
                    e._sigRejected = true;
                    throw e;
                }
                throw new Error(errInfo.message);
            }
            const urls = this.extractUrlsFromResult(JSON.parse(res.body));
            for (const u of urls) out.push(u);
        }
        return out;
    }

    async fetchWebPages(comicId, chapterId, pages, ep) {
        const out = [];
        for (let i = 0; i < pages.length; i += this.MAX_PAGES_PER_REQ) {
            const chunk = pages.slice(i, i + this.MAX_PAGES_PER_REQ);
            const res = await this.postImageUrl(ep, {
                comic_id: comicId,
                chapter_id: String(chapterId),
                pages: chunk,
            });
            if (res.status === 401) {
                throw new Error("该章节需登录后阅读，请在漫画源账号设置中登录花火漫画官网账号（HTTP 401）");
            }
            if (res.status < 200 || res.status >= 300) {
                throw new Error(this.parseFunctionError(res).message);
            }
            const urls = this.extractUrlsFromResult(JSON.parse(res.body));
            for (const u of urls) out.push(u);
        }
        return out;
    }

    comic = {
        loadInfo: async (id) => {
            const mid = this.cleanId(id);
            const selectFields = `${this.COMIC_SELECT},chapters(id,idx,title,image_count,category,updated_at)`;
            const arr = await this.apiGet(
                `/rest/v1/comics?id=eq.${encodeURIComponent(mid)}&select=${encodeURIComponent(selectFields)}`
            );
            const detail = Array.isArray(arr) ? arr[0] : null;
            if (!detail || typeof detail !== "object") {
                throw new Error("目标漫画在花火漫画不存在或已被下架");
            }
            const title = String(detail.title || "").trim();
            if (!title) throw new Error("漫画标题缺失");
            const cover = this.fixUrl(detail.cover_url || "");
            if (!cover) throw new Error("漫画封面缺失");

            const authors = Array.isArray(detail.authors)
                ? detail.authors.map(a => String(a || "").trim()).filter(Boolean)
                : [];
            const genreList = [];
            if (detail.categories && detail.categories.name) {
                genreList.push(String(detail.categories.name).trim());
            }
            if (Array.isArray(detail.tags)) {
                for (const t of detail.tags) {
                    const nm = t && typeof t.name === "string" ? t.name.trim() : "";
                    if (nm && !genreList.includes(nm)) genreList.push(nm);
                }
            }
            const tags = {};
            if (authors.length) tags["作者"] = authors;
            if (genreList.length) tags["标签"] = genreList;
            const reg = this.regionLabel(detail.region);
            if (reg) tags["地区"] = [reg];
            if (typeof detail.is_finished === "boolean") {
                tags["状态"] = [detail.is_finished ? "已完结" : "连载中"];
            }

            const rawChapters = Array.isArray(detail.chapters)
                ? detail.chapters.filter(ch => ch && ch.id != null && Number(ch.image_count || 0) > 0)
                : [];
            if (!rawChapters.length) {
                throw new Error("该作品暂无可用章节");
            }

            const catRank = (c) => (c === "normal" ? 0 : (c === "special" ? 1 : 2));
            const hasMultiCat = new Set(rawChapters.map(c => c.category || "normal")).size > 1;
            rawChapters.sort((a, b) => {
                const ra = catRank(a.category || "normal");
                const rb = catRank(b.category || "normal");
                if (ra !== rb) return ra - rb;
                return Number(a.idx || 0) - Number(b.idx || 0);
            });

            const chapters = new Map();
            let latestTime = "";
            for (const ch of rawChapters) {
                const chId = String(ch.id);
                const size = Number(ch.image_count || 0);
                this._chapterMeta.set(chId, { comicId: Number(mid), size: size });
                let chTitle = String(ch.title || `第${ch.idx || ""}话`).trim() || `章节 ${chId}`;
                if (hasMultiCat) {
                    if (ch.category === "volume" && !chTitle.includes("单行本") && !chTitle.includes("卷")) {
                        chTitle = `[单行本] ${chTitle}`;
                    } else if (ch.category === "special" && !chTitle.includes("番外") && !chTitle.includes("特典")) {
                        chTitle = `[番外] ${chTitle}`;
                    }
                }
                if (!chapters.has(chId)) {
                    chapters.set(chId, chTitle);
                }
                if (typeof ch.updated_at === "string" && ch.updated_at > latestTime) {
                    latestTime = ch.updated_at;
                }
            }

            let recommend = [];
            if (detail.categories && detail.categories.id != null) {
                try {
                    const recRaw = await this.apiPost(
                        "/rest/v1/rpc/get_random_comics",
                        {
                            p_limit: 6,
                            p_category_id: Number(detail.categories.id),
                            p_exclude_comic_id: String(mid),
                        },
                        false
                    );
                    recommend = this.parseComicList(recRaw);
                } catch (_) {}
            }

            const updateTime = latestTime ? latestTime.slice(0, 10) : String(detail.release_date || "").slice(0, 10);

            return new ComicDetails({
                title: title,
                subTitle: authors.join("，"),
                cover: cover,
                description: String(detail.summary || "").trim(),
                tags: tags,
                chapters: chapters,
                recommend: recommend,
                updateTime: updateTime,
                url: `${this.WEB_URL}/comic/${mid}`,
            });
        },

        loadEp: async (comicId, epId) => {
            const cidNum = Number(this.cleanId(comicId));
            const chId = this.cleanId(epId);
            let meta = this._chapterMeta.get(chId);
            if (!meta || !meta.size) {
                const arr = await this.apiGet(
                    `/rest/v1/comics?id=eq.${cidNum}&select=${encodeURIComponent("id,chapters(id,image_count)")}`
                );
                const chList = (Array.isArray(arr) && arr[0] && Array.isArray(arr[0].chapters)) ? arr[0].chapters : [];
                for (const ch of chList) {
                    if (ch && ch.id != null && Number(ch.image_count || 0) > 0) {
                        this._chapterMeta.set(String(ch.id), {
                            comicId: cidNum,
                            size: Number(ch.image_count),
                        });
                    }
                }
                meta = this._chapterMeta.get(chId);
            }
            const pageCount = meta ? Number(meta.size || 0) : 0;
            if (pageCount <= 0) {
                throw new Error("该章节暂无可用图片");
            }
            const pages = [];
            for (let i = 1; i <= pageCount; i++) {
                pages.push(String(i).padStart(3, "0"));
            }
            const ep = this.loadSetting("ai_sr") === true ? "hd" : "sd";
            let images = [];
            if (!this._signedClientDisabled) {
                try {
                    images = await this.fetchSignedPages(cidNum, chId, pages, ep);
                } catch (e) {
                    if (e && e._sigRejected) {
                        this._signedClientDisabled = true;
                    } else {
                        throw e;
                    }
                }
            }
            if (this._signedClientDisabled) {
                images = await this.fetchWebPages(cidNum, chId, pages, ep);
            }
            if (!images.length) {
                throw new Error("未获取到花火漫画章节图片地址");
            }
            return { images: images };
        },

        onImageLoad: (url, comicId, epId) => {
            const raw = String(url || "");
            const hashIdx = raw.indexOf("#hanabi_scramble=");
            const cleanUrl = this.fixUrl(hashIdx >= 0 ? raw.slice(0, hashIdx) : raw);
            let modifyImage = null;
            if (hashIdx >= 0) {
                const spec = raw.slice(hashIdx + "#hanabi_scramble=".length);
                const nums = spec.split(",").map(n => parseInt(n, 10));
                const cols = nums[0];
                const rows = nums[1];
                const perm = nums.slice(2);
                if (cols > 0 && rows > 0 && perm.length === cols * rows) {
                    modifyImage = `
                        function modifyImage(image) {
                            const cols = ${cols};
                            const rows = ${rows};
                            const perm = [${perm.join(",")}];
                            const w = image.width;
                            const h = image.height;
                            const out = Image.empty(w, h);
                            const tileRect = (idx) => {
                                const col = idx % cols;
                                const row = Math.floor(idx / cols);
                                const x0 = Math.floor(col * w / cols);
                                const x1 = Math.floor((col + 1) * w / cols);
                                const y0 = Math.floor(row * h / rows);
                                const y1 = Math.floor((row + 1) * h / rows);
                                return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
                            };
                            for (let dest = 0; dest < perm.length; dest++) {
                                const st = tileRect(perm[dest]);
                                const dt = tileRect(dest);
                                const cw = Math.min(st.w, dt.w);
                                const ch = Math.min(st.h, dt.h);
                                out.fillImageRangeAt(dt.x, dt.y, image, st.x, st.y, cw, ch);
                            }
                            return out;
                        }
                    `;
                }
            }
            return {
                url: cleanUrl,
                headers: {
                    "User-Agent": this.UA,
                    "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                },
                modifyImage: modifyImage,
            };
        },

        onThumbnailLoad: (url) => ({
            url: this.fixUrl(url),
            headers: {
                "User-Agent": this.UA,
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            },
        }),

        idMatch: "^\\d+$",

        link: {
            domains: ["web.hanabimanga.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/\/comic\/(\d+)/);
                return m ? m[1] : null;
            },
        },
    };
}
