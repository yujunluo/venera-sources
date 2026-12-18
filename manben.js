/**
 * 漫本 (www.manben.com) Venera 漫画源
 * 版本: 1.0.0
 * 站点为 DM5 系模板（封面/图片走 cdndm5 CDN），本源按实测页面结构实现：
 *   搜索 /search?title=关键词（站点只返回单页结果，无分页）
 *   详情 /mh-<slug>/  章节列表在 #chapterlistload .list（含查看更多后隐藏的章节）
 *   阅读 /m<cid>/     图片在 P.A.C.K.E.R. 包裹的 newImgs 里，需本地解包后再取地址
 * 图片必须带 Referer（不带返回 500），已在 comic.onImageLoad 中提供。
 * 站点对部分漫画做版权屏蔽（正文只剩提示文案），此时明确报错而不是返回空章节。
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
        return "源站接口鉴权异常（HTTP 401，该站无需注册登录）：临时访问凭证可能已过期，请刷新重试" + suffix;
    }
    if (isCfChallenge && (status === 403 || status === 503)) {
        return "触发网站 Cloudflare 人机验证拦截（并非需要登录账号）：请点击「完成人机验证」或切换代理节点后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被源站拒绝（HTTP 403）：可能是当前代理节点地区受限或触发防爬拦截，建议切换代理节点或分流" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在源站不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁或当前代理 IP 被源站临时限流（如共享节点被封禁），请切换代理节点 IP 或稍后再试（HTTP 429）" + suffix;
    }
    if (status >= 500) {
        return "源站服务器暂时故障或维护中（HTTP " + status + "），并非软件问题，请稍后重试或切换分流" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到源站服务器，请检查网络或代理设置" + suffix;
    }
    return "请求源站失败（HTTP " + status + "），请稍后重试或切换分流" + suffix;
}

class Manben extends ComicSource {
    name = "漫本";

    key = "manben";

    version = "1.0.3";

    tags = ["A级", "日漫", "中文", "直连"];

    minAppVersion = "1.6.3";

    url = "https://yujunluo.github.io/venera-sources/manben.js";

    HOST = "https://www.manben.com";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": referer || this.HOST + "/",
        };
    }

    async get(path, referer) {
        const response = await Network.get(this.HOST + path, this.headers(referer));
        if (response.status === 403 || response.status === 503) {
            throw new Error("原站拒绝访问（HTTP " + response.status + "），请检查网络或稍后重试");
        }
        if (response.status !== 200) throw new Error("原站请求失败：HTTP " + response.status);
        if (typeof response.body !== "string" || !response.body.trim()) throw new Error("原站返回空响应，请重试");
        return response.body;
    }

    text(node) {
        return node ? String(node.text || "").replace(/\s+/g, " ").trim() : "";
    }

    absolute(value) {
        const url = String(value || "").trim();
        if (/^https?:\/\//i.test(url)) return url;
        if (url.indexOf("//") === 0) return "https:" + url;
        if (url.indexOf("/") === 0) return this.HOST + url;
        return "";
    }

    // slug 形如 mh-congjintiankaishidangchengzhu
    comicId(value) {
        const s = String(value === null || value === undefined ? "" : value).trim();
        const m = s.match(/(?:^|\/)(mh-[a-z0-9-]+)\/?(?:[?#].*)?$/i);
        if (m) return m[1];
        if (/^mh-[a-z0-9-]+$/i.test(s)) return s;
        throw new Error("无效漫画ID");
    }

    episodeId(value) {
        const s = String(value === null || value === undefined ? "" : value).trim();
        const m = s.match(/(?:^|\/)m(\d+)\/?(?:[?#].*)?$/);
        if (m) return m[1];
        if (/^\d+$/.test(s)) return s;
        throw new Error("无效章节ID");
    }

    // 列表卡片：搜索结果(.bookList_2) 与 更新列表(.bookList_3) 结构一致
    card(node) {
        const cover = this.absolute((node.querySelector("img.cover") || node.querySelector("img") || {}).attributes?.src);
        if (!cover) throw new Error("列表条目缺少封面，网站结构可能已变化");
        const titleNode = node.querySelector("p.title a") || node.querySelector("p.title");
        if (!titleNode) throw new Error("列表条目缺少标题，网站结构可能已变化");
        const href = titleNode.attributes?.href || "";
        const id = this.comicId(href);
        const subtitle = this.text(node.querySelector(".msg"));
        return new Comic({
            id: id,
            title: this.text(titleNode),
            cover: cover,
            subtitle: subtitle,
            tags: [],
        });
    }

    list(doc, selector) {
        const result = [];
        const seen = new Set();
        for (const node of doc.querySelectorAll(selector)) {
            try {
                const comic = this.card(node);
                if (!seen.has(comic.id)) {
                    result.push(comic);
                    seen.add(comic.id);
                }
            } catch (e) {
                // 单个卡片结构异常不影响整页列表
            }
        }
        return result;
    }

    explore = [{
        title: "漫本",
        type: "singlePageWithMultiPart",
        load: async () => {
            const body = await this.get("/mh-updated/");
            const doc = new HtmlDocument(body);
            try {
                const comics = this.list(doc, ".bookList_3 .item");
                if (!comics.length) throw new Error("更新列表为空，网站可能已改版");
                return { "最近更新": comics };
            } finally {
                doc.dispose();
            }
        }
    }];

    search = {
        load: async (keyword) => {
            const key = String(keyword || "").trim();
            if (!key) throw new Error("请输入搜索关键词");
            const body = await this.get("/search?title=" + encodeURIComponent(key));
            const doc = new HtmlDocument(body);
            try {
                const comics = this.list(doc, ".bookList_2 .item");
                // 站点搜索只有单页结果
                return { comics: comics, maxPage: 1 };
            } finally {
                doc.dispose();
            }
        },
        optionList: []
    };

    chapters(doc) {
        const map = new Map();
        const box = doc.querySelector("#chapterlistload");
        if (!box) throw new Error("章节列表缺失，可能需要原站验证或该作品已被屏蔽");
        const items = [];
        for (const node of box.querySelectorAll("a")) {
            const href = node.attributes?.href || "";
            if (!/^\/m\d+\/?$/.test(href)) continue;
            const id = this.episodeId(href);
            const title = this.text(node);
            if (!title) continue;
            if (!map.has(id)) {
                map.set(id, title);
                items.push({ id: id, title: title });
            }
        }
        if (!items.length) return map;
        // 站点默认最新章节在前，按阅读顺序反转为最早 → 最新
        const ordered = new Map();
        for (let i = items.length - 1; i >= 0; i--) ordered.set(items[i].id, items[i].title);
        return ordered;
    }

    async loadInfo(value) {
        const id = this.comicId(value);
        const path = "/" + id + "/";
        const body = await this.get(path);
        if (/屏蔽处理|数据缺少/.test(body)) throw new Error("该作品已被原站屏蔽，无法阅读");
        const doc = new HtmlDocument(body);
        try {
            const info = doc.querySelector(".comicInfo");
            if (!info) throw new Error("漫画详情缺失，网站结构可能已变化");

            let title = this.text(info.querySelector(".info .title"));
            title = title.replace(/[\d.]+\s*分\s*[\d,.万]*\s*人评价/gi, "").trim();
            if (!title) throw new Error("漫画标题缺失");

            const cover = this.absolute((info.querySelector(".cover img") || {}).attributes?.src);
            if (!cover) throw new Error("漫画封面缺失");

            const author = this.text(info.querySelector(".info a.avatar"));
            const description = this.text(info.querySelector(".info p.content"));

            const tags = {};
            for (const node of info.querySelectorAll(".info p.gray span")) {
                const line = this.text(node).replace(/\s+/g, "");
                const m = line.match(/^(类别|类型|状态)[:：](.+)$/);
                if (m) tags[m[1] === "类别" ? "题材" : m[1]] = m[2].split("/").map(s => s.trim()).filter(Boolean);
            }
            if (author) tags["作者"] = [author];

            const chapters = this.chapters(doc);
            if (!chapters.size) throw new Error("未取得章节列表，请重试");

            const head = this.text(doc.querySelector(".chapterList .topBar"));
            const updated = head.match(/\d{4}-\d{2}-\d{2}/);

            return new ComicDetails({
                title: title,
                subtitle: author,
                cover: cover,
                description: description,
                tags: tags,
                chapters: chapters,
                isFavorite: false,
                subId: id,
                thumbnails: [cover],
                recommend: [],
                updateTime: updated ? updated[0] : "",
                url: this.HOST + path,
            });
        } finally {
            doc.dispose();
        }
    }

    // ---------- P.A.C.K.E.R. 解码（只解析字符串与字典，不执行站点脚本） ----------

    quoted(code, start) {
        const quote = code[start];
        if (quote !== "'" && quote !== '"') throw new Error("图片数据字符串格式变化");
        let result = "";
        for (let i = start + 1; i < code.length; i++) {
            const char = code[i];
            if (char === quote) return { value: result, end: i + 1 };
            if (char !== "\\") { result += char; continue; }
            const next = code[++i];
            const escapes = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", v: "\v", "0": "\0" };
            if (next === "u" || next === "x") {
                const size = next === "u" ? 4 : 2;
                const hex = code.substring(i + 1, i + 1 + size);
                if (!new RegExp("^[0-9a-f]{" + size + "}$", "i").test(hex)) throw new Error("图片数据转义不完整");
                result += String.fromCharCode(parseInt(hex, 16));
                i += size;
            } else if (next === "\n") {
                // 续行
            } else if (next === "\r") {
                if (code[i + 1] === "\n") i++;
            } else {
                result += Object.prototype.hasOwnProperty.call(escapes, next) ? escapes[next] : next;
            }
        }
        throw new Error("图片数据字符串被截断");
    }

    unpack(code) {
        if (!/eval\s*\(\s*function\s*\(p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e\s*,\s*d\s*\)/.test(code)) return code;
        let result = code;
        for (let round = 0; round < 5; round++) {
            const marker = /eval\s*\(\s*function\s*\(p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e\s*,\s*d\s*\)\s*\{[\s\S]*?return\s+p\s*;?\s*\}\s*\(\s*/.exec(result);
            if (!marker) break;
            const payload = this.quoted(result, marker.index + marker[0].length);
            const numbers = /^\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*/.exec(result.substring(payload.end));
            if (!numbers) throw new Error("图片数据字典格式变化");
            const base = Number(numbers[1]);
            const count = Number(numbers[2]);
            if (base < 2 || base > 62 || !Number.isSafeInteger(count) || count < 1 || count > result.length) {
                throw new Error("图片数据字典无效");
            }
            const dictionary = this.quoted(result, payload.end + numbers[0].length).value.split("|");
            if (dictionary.length < count) throw new Error("图片数据字典被截断");
            const words = Object.create(null);
            for (let n = 0; n < count; n++) {
                let value = n;
                let word = "";
                do {
                    const digit = value % base;
                    word = (digit > 35 ? String.fromCharCode(digit + 29) : digit.toString(36)) + word;
                    value = Math.floor(value / base);
                } while (value > 0);
                if (dictionary[n]) words[word] = dictionary[n];
            }
            const plain = payload.value.replace(/\b\w+\b/g, w => words[w] || w);
            const close = result.indexOf("))", payload.end);
            if (close < 0) break;
            result = result.slice(0, marker.index) + plain + result.slice(close + 2);
            if (plain === payload.value) break;
        }
        return result;
    }

    images(code) {
        const match = /\bnewImgs\s*=\s*(?:new\s+Array\s*\()?\s*\[/.exec(code);
        if (!match) throw new Error("阅读页缺少图片列表，可能需要原站验证或该作品已被屏蔽");
        const images = [];
        let position = match.index + match[0].length;
        while (code[position] !== "]") {
            const item = this.quoted(code, position);
            const url = this.absolute(item.value);
            if (url) images.push(url);
            position = item.end;
            const separator = /^\s*,?\s*/.exec(code.substring(position));
            position += separator[0].length;
            if (position >= code.length) throw new Error("图片地址数组被截断");
        }
        if (!images.length) throw new Error("原站没有提供可阅读图片");
        return [...new Set(images)];
    }

    async loadEp(comicValue, episodeValue) {
        const id = this.comicId(comicValue);
        const cid = this.episodeId(episodeValue);
        const pageUrl = this.HOST + "/m" + cid + "/";
        const body = await this.get("/m" + cid + "/", this.HOST + "/" + id + "/");
        if (/屏蔽处理|数据缺少/.test(body)) throw new Error("该章节已被原站屏蔽");
        const code = this.unpack(body);
        const chapterId = /\bCHAPTER_ID\s*=\s*(\d+)/.exec(code);
        if (chapterId && chapterId[1] !== cid) throw new Error("阅读页返回了其他章节");
        const comicMid = /\bCOMIC_MID\s*=\s*(\d+)/.exec(code);
        if (!comicMid) throw new Error("阅读页缺少作品ID，网站结构可能已变化");
        const images = this.images(code);
        return { images: images };
    }

    comic = {
        loadInfo: async id => this.loadInfo(id),
        loadEp: async (comicId, episodeId) => this.loadEp(comicId, episodeId),
        onImageLoad: (url, comicId, episodeId) => ({
            headers: this.headers(this.HOST + "/m" + this.episodeId(episodeId) + "/"),
        }),
        onThumbnailLoad: url => ({ headers: this.headers(this.HOST + "/") }),
    };
}
