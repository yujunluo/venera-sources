/**
 * 来漫画 (www.laimanhua88.com) Venera 漫画源
 * 版本: 1.0.0
 *
 * 站点是 qTcms 系老模板，整站 GB2312 编码，必须取原始字节后用 GBK 解码，否则中文全乱。
 * 结构：
 *   最新更新 /kanmanhua/zaixian_recent.html  → div.updateList li（封面在 a 的 i 属性里）
 *   分类     /kanmanhua/rexue/ 第 N 页 → /kanmanhua/rexue/N.html；国漫/日漫是 /kanmanhua/zaixian_dlmh/N.html
 *   详情     /kanmanhua/<id>/ → og: 元数据齐全，章节在 #play_0 ul li a（最新在前，需反转）
 *   阅读     /kanmanhua/<id>/<cid>.html 里的 var picTree='<base64>'，解 base64 → UTF-8 → 按 $qingtiandy$ 切分
 *
 * 图片：图床为 mhpicXX.tgmhfc.uk，需直连（走机房代理会被 Cloudflare 403，家宽/移动网络正常）。
 * 搜索：站内搜索 POST /s81/search/ 会 302 到 /ee/search/result/，该页有 Cloudflare 人机验证，
 *       非浏览器环境无法通过，故本源搜索提示不可用，浏览走分类。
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

class Laimanhua extends ComicSource {
    name = "来漫画";

    key = "laimanhua";

    version = "1.0.3";

    tags = ["B级", "综合", "中文", "直连"];

    minAppVersion = "1.6.3";

    url = "https://yujunluo.github.io/venera-sources/laimanhua.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    // 图床集群，同一张图在多个别名上都有，取第一个可用即可
    PIC_HOSTS = [
        "https://mhpic5eer.tgmhfc.uk",
        "https://mhpic7ffr.tgmhfc.uk",
        "https://mhpicwwt.tgmhfc.uk",
    ];

    settings = {
        domain: {
            title: "主域名",
            type: "input",
            default: "www.laimanhua88.com",
        },
    };

    baseUrl() {
        let d = this.loadSetting("domain");
        d = String(d === null || d === undefined ? "" : d).trim();
        if (!d) d = "www.laimanhua88.com";
        d = d.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
        return "https://" + d;
    }

    headers(refer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9",
            "Referer": refer || this.baseUrl() + "/",
        };
    }

    text(value) {
        return String(value === null || value === undefined ? "" : value)
            .replace(/<[^>]+>/g, " ")
            .replace(/\s+/g, " ")
            .trim();
    }

    async getHtml(path, refer) {
        const url = /^https?:/i.test(path) ? path : this.baseUrl() + path;
        const res = await Network.fetchBytes("GET", url, this.headers(refer));
        if (res.status !== 200) throw new Error(__wbHttpErr(res));
        return Convert.decodeGbk(res.body);
    }

    comicId(href) {
        const s = String(href === null || href === undefined ? "" : href).trim();
        const m = s.match(/\/kanmanhua\/([^\/?#]+)\/?(?:[?#].*)?$/);
        if (!m) return null;
        const id = m[1];
        if (id === "zaixian_recent" || id === "index") return null;
        if (/^[A-Za-z0-9_-]+$/.test(id)) return id;
        return null;
    }

    chapterId(href) {
        const m = String(href === null || href === undefined ? "" : href)
            .match(/\/kanmanhua\/[^\/]+\/(\d+)\.html/);
        return m ? m[1] : null;
    }

    toComic(li) {
        const link = li.querySelector("dl dt a") || li.querySelector("a.video") || li.querySelector("a.pic");
        if (!link) return null;
        const attrs = link.attributes || {};
        const id = this.comicId(attrs["href"]);
        if (!id) return null;

        let title = this.text(attrs["title"] || link.text);
        if (!title) return null;

        let cover = "";
        const img = li.querySelector("img");
        if (img) {
            const ia = img.attributes || {};
            cover = String(ia["src"] || ia["data-src"] || ia["data-original"] || "");
        }
        if (!cover && attrs["i"]) cover = String(attrs["i"]);

        const latest = li.querySelector("a.yellow") || li.querySelector("a.red");
        const subtitle = latest ? this.text(latest.text) : "";

        const tags = [];
        if (latest) tags.push("更新");

        return new Comic({
            id: id,
            title: title,
            subtitle: subtitle,
            cover: cover,
            tags: tags,
            description: "",
        });
    }

    parseComics(doc) {
        let items = doc.querySelectorAll("#dmList li");
        if (!items.length) items = doc.querySelectorAll(".updateList li");
        if (!items.length) items = doc.querySelectorAll("ul li");

        const comics = [];
        const seen = new Set();
        for (const li of items) {
            let comic = null;
            try {
                comic = this.toComic(li);
            } catch (e) {
                comic = null;
            }
            if (!comic) continue;
            if (seen.has(comic.id)) continue;
            seen.add(comic.id);
            comics.push(comic);
        }
        return comics;
    }

    maxPageFrom(html, current) {
        const total = html.match(/共\s*<strong>\s*(\d+)\s*<\/strong>/);
        const per = html.match(/每页[^<]*<strong>\s*(\d+)\s*<\/strong>/);
        if (total && per) {
            const t = parseInt(total[1], 10);
            const p = parseInt(per[1], 10);
            if (t > 0 && p > 0) return Math.max(1, Math.ceil(t / p));
        }
        return current;
    }

    async loadListPage(url, page) {
        const html = await this.getHtml(url);
        const doc = new HtmlDocument(html);
        const comics = this.parseComics(doc);
        if (!comics.length) {
            if (page > 1) return { comics: [], maxPage: page - 1 };
            throw new Error("未解析到漫画列表，网站结构可能已变化");
        }
        return { comics: comics, maxPage: this.maxPageFrom(html, page + 1) };
    }

    explore = [
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async (page) => {
                const current = Math.max(1, Number(page) || 1);
                if (current > 1) return { comics: [], maxPage: 1 };
                return await this.loadListPage("/kanmanhua/zaixian_recent.html", 1);
            },
        },
        {
            title: "少年热血",
            type: "multiPageComicList",
            load: async (page) => {
                const current = Math.max(1, Number(page) || 1);
                const url = current === 1 ? "/kanmanhua/rexue/" : "/kanmanhua/rexue/" + current + ".html";
                return await this.loadListPage(url, current);
            },
        },
        {
            title: "国产漫画",
            type: "multiPageComicList",
            load: async (page) => {
                const current = Math.max(1, Number(page) || 1);
                return await this.loadListPage("/kanmanhua/zaixian_dlmh/" + current + ".html", current);
            },
        },
        {
            title: "日本漫画",
            type: "multiPageComicList",
            load: async (page) => {
                const current = Math.max(1, Number(page) || 1);
                return await this.loadListPage("/kanmanhua/zaixian_rhmh/" + current + ".html", current);
            },
        },
        {
            title: "武侠格斗",
            type: "multiPageComicList",
            load: async (page) => {
                const current = Math.max(1, Number(page) || 1);
                const url = current === 1 ? "/kanmanhua/gedou/" : "/kanmanhua/gedou/" + current + ".html";
                return await this.loadListPage(url, current);
            },
        },
        {
            title: "科幻魔幻",
            type: "multiPageComicList",
            load: async (page) => {
                const current = Math.max(1, Number(page) || 1);
                const url = current === 1 ? "/kanmanhua/kehuan/" : "/kanmanhua/kehuan/" + current + ".html";
                return await this.loadListPage(url, current);
            },
        },
        {
            title: "爆笑喜剧",
            type: "multiPageComicList",
            load: async (page) => {
                const current = Math.max(1, Number(page) || 1);
                const url = current === 1 ? "/kanmanhua/gaoxiao/" : "/kanmanhua/gaoxiao/" + current + ".html";
                return await this.loadListPage(url, current);
            },
        },
        {
            title: "恐怖灵异",
            type: "multiPageComicList",
            load: async (page) => {
                const current = Math.max(1, Number(page) || 1);
                const url = current === 1 ? "/kanmanhua/kongbu/" : "/kanmanhua/kongbu/" + current + ".html";
                return await this.loadListPage(url, current);
            },
        },
    ];

    search = {
        load: async (keyword, options, page) => {
            throw new Error("来漫画站内搜索页受 Cloudflare 强制人机盾拦截（该站无需注册登录账号），源内暂无法直接搜索，请通过发现页或分类浏览");
        },
    };

    async loadInfo(id) {
        const comicId = String(id || "").trim();
        if (!/^[A-Za-z0-9_-]+$/.test(comicId)) throw new Error("无效的漫画ID");

        const html = await this.getHtml("/kanmanhua/" + comicId + "/");
        const doc = new HtmlDocument(html);

        const meta = (prop) => {
            const node = doc.querySelector('meta[property="' + prop + '"]');
            if (!node) return "";
            const attrs = node.attributes || {};
            return this.text(attrs["content"] || "");
        };

        let title = meta("og:title");
        if (!title) {
            const h1 = doc.querySelector("h1");
            title = h1 ? this.text(h1.text) : "";
        }
        if (!title) throw new Error("未取到漫画标题，页面结构可能已变化");

        const cover = meta("og:image");
        const description = meta("og:description");
        const author = meta("og:novel:author");
        const status = meta("og:novel:status");
        const category = meta("og:novel:category");
        const updateTime = meta("og:novel:update_time");

        const tags = {};
        if (category) tags["题材"] = [category];
        if (author) tags["作者"] = [author];
        if (status) tags["状态"] = [status];

        const nodes = doc.querySelectorAll("#play_0 ul li a");
        const list = [];
        for (const node of nodes) {
            const attrs = node.attributes || {};
            const cid = this.chapterId(attrs["href"]);
            if (!cid) continue;
            const name = this.text(attrs["title"] || node.text);
            list.push({ id: cid, title: name || ("第" + cid + "话") });
        }
        if (!list.length) throw new Error("未取到章节列表，请重试");

        // 页面是最新话在前，反转成阅读顺序
        list.reverse();

        const chapters = new Map();
        for (const item of list) {
            if (chapters.has(item.id)) continue;
            chapters.set(item.id, item.title);
        }

        return new ComicDetails({
            title: title,
            subtitle: author,
            cover: cover,
            description: description,
            tags: tags,
            chapters: chapters,
            isFavorite: false,
            subId: comicId,
            thumbnails: cover ? [cover] : [],
            recommend: [],
            updateTime: updateTime,
            url: this.baseUrl() + "/kanmanhua/" + comicId + "/",
        });
    }

    // 图片路径含中文，按段编码（/ 保留）
    encodePath(path) {
        const parts = String(path || "").split("/");
        const out = [];
        for (const seg of parts) {
            if (!seg) {
                out.push(seg);
                continue;
            }
            try {
                out.push(encodeURIComponent(seg));
            } catch (e) {
                out.push(seg);
            }
        }
        return out.join("/");
    }

    decodePicTree(raw) {
        if (!raw) return "";
        let s = String(raw).trim();
        if (!s) return "";
        // 少数老章节是十六进制 + 23 偏移的混淆，先还原
        if (s.indexOf("JLmh160") !== -1) {
            const arr = s.split("JLmh160").join("").split("$qingtiandy$");
            let out = s.split("JLmh160").join("");
            for (const seg of arr) {
                let str = "";
                for (let i = 0; i + 1 < seg.length; i += 2) {
                    const code = parseInt(seg.substr(i, 2), 10) + 23;
                    if (!isNaN(code)) str += String.fromCharCode(code);
                }
                if (seg) out = out.split(seg).join(str);
            }
            s = out;
        }
        // 已经是明文路径（以 / 开头、带 http:// 或含 $ 分隔符）就直接用，否则当 base64 解
        if (s.charAt(0) === "/" || /^https?:\/\//i.test(s) || s.indexOf("$") !== -1) return s;
        try {
            return Convert.decodeUtf8(Convert.decodeBase64(s));
        } catch (e) {
            return s;
        }
    }

    async loadEp(comicValue, episodeValue) {
        const comicId = String(comicValue || "").trim();
        const epId = String(episodeValue || "").trim();
        if (!/^[A-Za-z0-9_-]+$/.test(comicId)) throw new Error("无效的漫画ID");
        if (!/^\d+$/.test(epId)) throw new Error("无效的章节ID");

        const pageUrl = "/kanmanhua/" + comicId + "/" + epId + ".html";
        const refer = this.baseUrl() + "/kanmanhua/" + comicId + "/";
        const html = await this.getHtml(pageUrl, refer);

        let raw = "";
        let m = html.match(/var\s+picTree\s*=\s*'([^']*)'/);
        if (!m) m = html.match(/var\s+picTree\s*=\s*"([^"]*)"/);
        if (m) raw = m[1];
        if (!raw) {
            m = html.match(/picTree\s*=\s*'([^']+)'/);
            if (m) raw = m[1];
        }
        const decoded = this.decodePicTree(raw);
        if (!decoded) throw new Error("未解析到图片，可能该话已下架");

        const parts = decoded.split("$qingtiandy$");
        const images = [];
        const host = this.PIC_HOSTS[0];
        for (const part of parts) {
            let s = String(part === null || part === undefined ? "" : part).trim();
            if (!s) continue;
            if (/^https?:\/\//i.test(s)) {
                images.push(s);
                continue;
            }
            if (s.charAt(0) !== "/") s = "/" + s;
            images.push(host + this.encodePath(s));
        }
        if (!images.length) throw new Error("该章节没有可阅读图片");

        return { images: images };
    }

    comic = {
        loadInfo: async (id) => this.loadInfo(id),
        loadEp: async (comicId, episodeId) => this.loadEp(comicId, episodeId),
        onImageLoad: (url, comicId, episodeId) => ({
            headers: {
                "User-Agent": this.UA,
                "Referer": this.baseUrl() + "/kanmanhua/" + String(comicId || "") + "/",
            },
        }),
        onThumbnailLoad: (url) => ({
            headers: {
                "User-Agent": this.UA,
                "Referer": this.baseUrl() + "/",
            },
        }),
    };
}
