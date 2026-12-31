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

    version = "1.0.4";

    tags = ["B级", "综合", "中文", "直连"];

    minAppVersion = "1.6.3";

    url = "https://yujunluo.github.io/venera-sources/laimanhua.js";

    UA = "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

    HOSTS = [
        "https://m.laimanhua88.com",
        "https://www.laimanhua88.com",
    ];

    _activeHost = "";

    // 图床集群，按实测存活优先级排列并在 onImageLoad 支持失败自动切换
    PIC_HOSTS = [
        "https://mhpic7ffr.tgmhfc.uk",
        "https://mhpic6.tgmhfc.uk",
        "https://mhpic5.kingwar.cn",
        "https://mhpic6.kingwar.cn",
        "https://mhpic88.miyeye.cn:8443",
    ];

    settings = {
        domain: {
            title: "主域名",
            type: "input",
            default: "m.laimanhua88.com",
        },
    };

    baseUrl() {
        if (this._activeHost) return this._activeHost;
        let d = this.loadSetting("domain");
        d = String(d === null || d === undefined ? "" : d).trim();
        d = d.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
        if (!d || d === "www.laimanhua88.com" || d.indexOf("laimanhua88.com") === -1) {
            d = "m.laimanhua88.com";
        }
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

    decodeBodyBytes(buf) {
        const utf = Convert.decodeUtf8(buf).replace(/^\uFEFF/, "");
        if (/charset=["']?(?:gbk|gb2312)/i.test(utf)) {
            return Convert.decodeGbk(buf);
        }
        return utf;
    }

    async getHtml(path, refer) {
        if (/^https?:/i.test(path)) {
            const res = await Network.fetchBytes("GET", path, this.headers(refer));
            if (res.status !== 200) throw new Error(__wbHttpErr(res));
            return this.decodeBodyBytes(res.body);
        }
        const rel = path.startsWith("/") ? path : ("/" + path);
        const primary = this.baseUrl();
        const candidates = [primary];
        for (const h of this.HOSTS) {
            if (candidates.indexOf(h) === -1) candidates.push(h);
        }
        let lastErr = null;
        for (const host of candidates) {
            try {
                const res = await Network.fetchBytes("GET", host + rel, this.headers(refer || (host + "/")));
                if (res.status === 200) {
                    this._activeHost = host;
                    return this.decodeBodyBytes(res.body);
                }
                lastErr = new Error(__wbHttpErr(res));
                if (res.status !== 404 && res.status < 500) break;
            } catch (e) {
                lastErr = e;
            }
        }
        throw lastErr || new Error("连接来漫画服务器失败，请检查网络连接");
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
        const link = li.querySelector("a.title") ||
            li.querySelector(".itemImg a") ||
            li.querySelector("a.ImgA") ||
            li.querySelector("dl dt a") ||
            li.querySelector("a.video") ||
            li.querySelector("a.pic") ||
            li.querySelector("a[href*='/kanmanhua/']");
        if (!link) return null;
        const attrs = link.attributes || {};
        const href = attrs["href"] || li.querySelector("a[href*='/kanmanhua/']")?.attributes?.["href"] || "";
        const id = this.comicId(href);
        if (!id) return null;

        const txtNode = li.querySelector("a.title") || li.querySelector("a.txtA") || link;
        let title = this.text(attrs["title"] || txtNode.text || link.text);
        if (!title) return null;

        let cover = "";
        const img = li.querySelector("img");
        if (img) {
            const ia = img.attributes || {};
            cover = String(ia["src"] || ia["data-src"] || ia["data-original"] || "").trim();
        }
        if (!cover && attrs["i"]) cover = String(attrs["i"]).trim();
        if (cover.startsWith("//")) cover = "https:" + cover;
        else if (cover.startsWith("/")) cover = this.baseUrl() + cover;
        if (!cover || !/^https?:\/\//i.test(cover)) return null;

        const latestNode = li.querySelector("span.info") ||
            li.querySelector(".itemTxt p.txtItme") ||
            li.querySelector("a.yellow") ||
            li.querySelector("a.red");
        const subtitle = latestNode ? this.text(latestNode.text) : "";

        const tags = [];
        const pdNode = li.querySelector("span.pd");
        if (pdNode && this.text(pdNode.text)) {
            tags.push(this.text(pdNode.text));
        } else if (subtitle) {
            tags.push("更新");
        }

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
        let items = doc.querySelectorAll(".UpdateList .itemBox, #listbody li, ul.col_3_1 li");
        if (!items.length) items = doc.querySelectorAll("#dmList li, .updateList li");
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
        try {
            const comics = this.parseComics(doc);
            if (!comics.length) {
                if (page > 1) return { comics: [], maxPage: page - 1 };
                throw new Error("未解析到漫画列表，网站结构可能已变化");
            }
            return { comics: comics, maxPage: this.maxPageFrom(html, page) };
        } finally {
            doc.dispose();
        }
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
            title: "热门排行",
            type: "multiPageComicList",
            load: async (page) => {
                const current = Math.max(1, Number(page) || 1);
                if (current > 1) return { comics: [], maxPage: 1 };
                return await this.loadListPage("/kanmanhua/zaixian_hit.html", 1);
            },
        },
        {
            title: "首页精选",
            type: "multiPageComicList",
            load: async (page) => {
                const current = Math.max(1, Number(page) || 1);
                if (current > 1) return { comics: [], maxPage: 1 };
                return await this.loadListPage("/", 1);
            },
        },
    ];

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = Math.max(1, Number(page) || 1);
            if (p > 1) return { comics: [], maxPage: 1 };
            const html = await this.getHtml(`https://m.laimanhua88.com/statics/search.aspx?key=${encodeURIComponent(kw)}`);
            const doc = new HtmlDocument(html);
            try {
                const comics = this.parseComics(doc);
                return { comics: comics, maxPage: 1 };
            } finally {
                doc.dispose();
            }
        },
        optionList: [],
    };

    async loadInfo(id) {
        const comicId = String(id || "").trim();
        if (!/^[A-Za-z0-9_-]+$/.test(comicId)) throw new Error("无效的漫画ID");

        const html = await this.getHtml("/kanmanhua/" + comicId + "/");
        const doc = new HtmlDocument(html);
        try {
            const meta = (prop) => {
                const node = doc.querySelector('meta[property="' + prop + '"]');
                if (!node) return "";
                const attrs = node.attributes || {};
                return this.text(attrs["content"] || "");
            };

            let title = meta("og:title");
            if (!title) {
                const detailsMatch = html.match(/qingtiancms_Details\s*=\s*\{[^}]*title\s*:\s*"([^"]+)"/);
                if (detailsMatch) title = this.text(detailsMatch[1]);
            }
            if (!title) {
                const coverImg = doc.querySelector("#Cover img");
                if (coverImg && coverImg.attributes?.["title"]) {
                    title = this.text(coverImg.attributes["title"]);
                }
            }
            if (!title) {
                const h1 = doc.querySelector("h1");
                title = h1 ? this.text(h1.text) : "";
            }
            if (!title) {
                const tNode = doc.querySelector("title");
                if (tNode) title = this.text(tNode.text).split(/漫画|[,-]/)[0].trim();
            }
            if (!title) throw new Error("未取到漫画标题，页面结构可能已变化");

            let cover = meta("og:image");
            if (!cover) {
                const coverImg = doc.querySelector("#Cover img");
                cover = String(coverImg?.attributes?.["src"] || "").trim();
            }
            if (cover.startsWith("//")) cover = "https:" + cover;

            let description = meta("og:description");
            if (!description) {
                const descNode = doc.querySelector("p.txtDesc");
                if (descNode) description = this.text(descNode.text).replace(/^介绍[:：]\s*/, "");
            }

            let author = meta("og:novel:author");
            let status = meta("og:novel:status");
            let category = meta("og:novel:category");
            let updateTime = meta("og:novel:update_time");

            const subItems = doc.querySelectorAll(".Introduct_Sub .sub_r p.txtItme");
            if (!author && subItems.length >= 2) author = this.text(subItems[1].text);
            if (!category && subItems.length >= 3) category = this.text(subItems[2].text);
            if (!updateTime) {
                const dateNode = doc.querySelector(".Introduct_Sub .date");
                if (dateNode) updateTime = this.text(dateNode.text);
            }

            const tags = {};
            if (category) tags["题材"] = [category];
            if (author) tags["作者"] = [author];
            if (status) tags["状态"] = [status];

            let nodes = doc.querySelectorAll("#mh-chapter-list-ol-0 li a, #play_0 ul li a");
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
        } finally {
            doc.dispose();
        }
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
        let m = html.match(/var\s+qTcms_S_m_murl_e\s*=\s*"([^"]+)"/) ||
            html.match(/var\s+qTcms_S_m_murl_e\s*=\s*'([^']+)'/) ||
            html.match(/var\s+picTree\s*=\s*'([^']*)'/) ||
            html.match(/var\s+picTree\s*=\s*"([^"]*)"/) ||
            html.match(/picTree\s*=\s*'([^']+)'/);
        if (m) raw = m[1];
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
        onImageLoad: (url, comicId, episodeId) => {
            const rawUrl = String(url || "");
            const referer = this.baseUrl() + "/kanmanhua/" + String(comicId || "") + "/";
            const pathMatch = rawUrl.match(/^https?:\/\/[^/]+(\/.*)$/i);
            const relPath = pathMatch ? pathMatch[1] : "";
            const buildCfg = (hostIdx) => {
                const targetUrl = (hostIdx === 0 || !relPath)
                    ? rawUrl
                    : (this.PIC_HOSTS[hostIdx] + relPath);
                return {
                    url: targetUrl,
                    headers: {
                        "User-Agent": this.UA,
                        "Referer": referer,
                    },
                    onLoadFailed: (relPath && hostIdx + 1 < this.PIC_HOSTS.length)
                        ? () => buildCfg(hostIdx + 1)
                        : undefined,
                };
            };
            return buildCfg(0);
        },
        onThumbnailLoad: (url) => ({
            headers: {
                "User-Agent": this.UA,
                "Referer": this.baseUrl() + "/",
            },
        }),
    };
}
