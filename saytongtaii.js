/**
 * 俊美图 (meijuntu.com) Venera 漫画源
 * 版本: 1.0.0
 * 协议: HTML 列表/搜索/分类解析 + 相册逐页直取原图（图床无防盗链）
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

class SayTongTaii extends ComicSource {
    name = "Mê Đắm Truyện";

    key = "saytongtaii";

    version = "1.0.0";

    minAppVersion = "1.4.0";

    tags = ["A级", "综合", "直连"];

    url = "https://yujunluo.github.io/venera-sources/saytongtaii.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://saytongtaii.site";

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.8",
            "Referer": referer || (this.baseUrl + "/")
        };
    }

    unescape(str) {
        return String(str || "")
            .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(parseInt(d, 10)))
            .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
            .replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'")
            .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
    }

    clean(s) {
        return this.unescape(String(s || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    }

    toPath(u) {
        let s = String(u || "").trim().replace(/^["']|["']$/g, "");
        if (!s) return "";
        if (s.indexOf("http") === 0) {
            const m = s.match(/^https?:\/\/[^\/]+(\/.*)$/);
            return m ? m[1] : "";
        }
        if (s.indexOf("//") === 0) {
            const m = s.match(/^\/\/[^\/]+(\/.*)$/);
            return m ? m[1] : "";
        }
        return s.charAt(0) === "/" ? s : ("/" + s);
    }

    fixImg(u) {
        let s = String(u || "").trim().replace(/^["']|["']$/g, "");
        if (s.indexOf("//") === 0) s = "https:" + s;
        if (s.charAt(0) === "/") s = this.baseUrl + s;
        return s.replace(/^https?:\/\/(?:www\.)?medamtruyen\.com\//i, this.baseUrl + "/");
    }

    async getHtml(url, referer) {
        const res = await Network.get(url, this.headers(referer));
        if (res.status !== 200) throw __wbHttpErr(res);
        return res.body || "";
    }

    parseCards(html) {
        const src = String(html || "");
        const comics = [];
        const seen = {};
        const parts = src.split(/<div class=["']?comic-block["']?>/);
        for (let i = 1; i < parts.length; i++) {
            const b = parts[i];
            let href = "";
            const lm = b.match(/<a[^>]*class=["']?comic-block-link["']?[^>]*>/);
            if (lm) {
                const hm = lm[0].match(/\bhref=["']?([^"'\s>]+)/);
                if (hm) href = hm[1];
            }
            if (!href) continue;
            const path = this.toPath(href);
            if (!path || path.indexOf("/truyen/") !== 0 || seen[path]) continue;
            let title = "";
            const tm = b.match(/<h3[^>]*class=["']?comic-block-title[^>]*>([\s\S]*?)<\/h3>/);
            if (tm) title = this.clean(tm[1]);
            if (!title) {
                const am = b.match(/<img[^>]+alt=["']([^"']+)["']/);
                if (am) title = this.clean(am[1]).replace(/^Truyện Tranh\s+/i, "");
            }
            let cover = "";
            const im = b.match(/<img[^>]*>/);
            if (im) {
                const sm = im[0].match(/\bsrc=["']?([^"'\s>]+)/);
                if (sm) cover = sm[1];
            }
            if (!title || !cover) continue;
            if (cover.indexOf("//") === 0) cover = "https:" + cover;
            seen[path] = true;
            comics.push(new Comic({ id: path, title: title, cover: cover }));
        }
        return comics;
    }

    maxPageOf(html) {
        let max = 0;
        const re = /<option[^>]+value=["']?[^"'>]*trang=(\d+)/g;
        let m;
        while ((m = re.exec(String(html || ""))) !== null) {
            const n = parseInt(m[1], 10);
            if (n > max) max = n;
        }
        if (max === 0) {
            const re2 = /[?&]trang=(\d+)/g;
            while ((m = re2.exec(String(html || ""))) !== null) {
                const n = parseInt(m[1], 10);
                if (n > max) max = n;
            }
        }
        return max;
    }

    makeTab(slug, title) {
        return {
            title: title,
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const url = this.baseUrl + "/the-loai/" + slug + "/?trang=" + p;
                const html = await this.getHtml(url);
                const comics = this.parseCards(html);
                const mx = this.maxPageOf(html);
                return { comics: comics, maxPage: Math.max(mx, comics.length > 0 ? p : 1) };
            }
        };
    }

    makeListTab(path, title) {
        return {
            title: title,
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const url = this.baseUrl + path + "?trang=" + p;
                const html = await this.getHtml(url);
                const comics = this.parseCards(html);
                const mx = this.maxPageOf(html);
                return { comics: comics, maxPage: Math.max(mx, comics.length > 0 ? p : 1) };
            }
        };
    }

    explore = [
        {
            title: "Mới cập nhật",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const html = await this.getHtml(this.baseUrl + "/truyen-moi-cap-nhat/?trang=" + p);
                const comics = this.parseCards(html);
                const mx = this.maxPageOf(html);
                return { comics: comics, maxPage: Math.max(mx, comics.length > 0 ? p : 1) };
            }
        },
        {
            title: "Truyện mới",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const html = await this.getHtml(this.baseUrl + "/truyen-moi/?trang=" + p);
                const comics = this.parseCards(html);
                const mx = this.maxPageOf(html);
                return { comics: comics, maxPage: Math.max(mx, comics.length > 0 ? p : 1) };
            }
        }
    ];

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            const p = Math.max(1, Number(page) || 1);
            if (!kw || p > 1) return { comics: [], maxPage: 1 };
            const res = await Network.post(
                this.baseUrl + "/wp-admin/admin-ajax.php",
                {
                    "User-Agent": this.UA,
                    "Accept": "application/json, text/javascript, */*; q=0.01",
                    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
                    "X-Requested-With": "XMLHttpRequest",
                    "Referer": this.baseUrl + "/"
                },
                "action=searchtax&keyword=" + encodeURIComponent(kw)
            );
            if (res.status !== 200) throw __wbHttpErr(res);
            let d = null;
            try {
                d = JSON.parse(res.body);
            } catch (e) {
                throw new Error("Mê Đắm Truyện：搜索响应解析失败");
            }
            const arr = (d && d.data && d.data.length) ? d.data : [];
            const comics = [];
            const seen = {};
            for (let i = 0; i < arr.length; i++) {
                const it = arr[i];
                if (!it || !it.link) continue;
                const path = this.toPath(it.link);
                if (!path || seen[path]) continue;
                let cover = String(it.img || "");
                if (cover.indexOf("//") === 0) cover = "https:" + cover;
                seen[path] = true;
                comics.push(new Comic({ id: path, title: this.clean(it.title), cover: cover }));
            }
            return { comics: comics, maxPage: 1 };
        }
    };

    comic = {
        loadInfo: async (id) => {
            const path = this.toPath(id);
            const url = this.baseUrl + path;
            const html = await this.getHtml(url);

            let title = "";
            let tm = html.match(/<h2[^>]*class=["']?comic-title["']?[^>]*>([\s\S]*?)<\/h2>/);
            if (tm) title = this.clean(tm[1]);
            if (!title) {
                tm = html.match(/<title>([^<]*)/);
                if (tm) title = this.clean(tm[1]).split("—")[0].split("|")[0].trim();
            }

            let cover = "";
            const cm = html.match(/comic-desc-img[^>]*background-image:\s*url\(([^)]+)\)/);
            if (cm) cover = cm[1].replace(/^["']|["']$/g, "").trim();
            if (!cover) {
                const om = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i);
                if (om) cover = om[1];
            }
            if (cover.indexOf("//") === 0) cover = "https:" + cover;

            let author = "";
            const am = html.match(/<strong>\s*Tác giả:\s*<\/strong>([\s\S]{0,300}?)<\/li>/);
            if (am) {
                const t = this.clean(am[1]);
                if (t && t.indexOf("Đang cập nhật") < 0) author = t;
            }

            let status = "";
            const sm = html.match(/<strong>\s*Tình trạng:\s*<\/strong>([\s\S]{0,200}?)<\/li>/);
            if (sm) status = this.clean(sm[1]);

            const genres = [];
            const gm = html.match(/<div[^>]*class=["']?comic-desc-tags[^>]*>([\s\S]*?)<\/div>/);
            if (gm) {
                const re = /<a[^>]*>([\s\S]*?)<\/a>/g;
                let m;
                while ((m = re.exec(gm[1])) !== null) {
                    const g = this.clean(m[1]).replace(/^#+/, "");
                    if (g && genres.indexOf(g) < 0) genres.push(g);
                }
            }

            let desc = "";
            const dm = html.match(/<div[^>]*class=["']?hide-long-text[^>]*>([\s\S]*?)<div[^>]*class=["']?hide-long-text-shadow/);
            if (dm) {
                const ps = dm[1].match(/<p[^>]*>[\s\S]*?<\/p>/g) || [];
                const arr = [];
                for (let i = 0; i < ps.length; i++) {
                    const t = this.clean(ps[i]);
                    if (!t) continue;
                    if (t.indexOf("được cập nhật sớm nhất tại website") >= 0) continue;
                    if (t.indexOf("Bạn đọc đừng quên để lại bình luận") >= 0) continue;
                    arr.push(t);
                }
                desc = arr.length ? arr.join("\n\n") : this.clean(dm[1]);
            }
            if (!desc) {
                const om = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)/i);
                if (om) desc = this.clean(om[1]);
            }

            const chapters = new Map();
            const chRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/g;
            let mm;
            while ((mm = chRe.exec(html)) !== null) {
                const attrs = mm[1];
                if (!/class=["']?[^"']*\bchapter-link\b/.test(attrs)) continue;
                const hm = attrs.match(/\bhref=["']?([^"'\s>]+)/);
                if (!hm) continue;
                const pth = this.toPath(hm[1]);
                if (!pth || chapters.has(pth)) continue;
                if (/chap-0\/?$/i.test(pth)) continue;
                let name = this.clean(mm[2]);
                if (!name) name = pth;
                chapters.set(pth, name);
            }
            if (chapters.size === 0) throw new Error("Mê Đắm Truyện：未能解析到章节列表");

            const tagMap = {};
            if (author) tagMap["作者"] = [author];
            if (status) tagMap["状态"] = [status];
            if (genres.length > 0) tagMap["标签"] = genres;

            return new ComicDetails({
                title: title,
                cover: cover,
                description: desc,
                tags: tagMap,
                chapters: chapters,
                url: path
            });
        },

        loadEp: async (comicId, epId) => {
            const path = this.toPath(epId);
            const url = this.baseUrl + path;
            const html = await this.getHtml(url, this.baseUrl + this.toPath(comicId));

            let pid = "";
            let pm = html.match(/data-postid=["']?(\d+)/i);
            if (pm) pid = pm[1];
            if (!pid) {
                pm = html.match(/"postId"\s*:\s*"?(\d+)/);
                if (pm) pid = pm[1];
            }
            if (!pid) throw new Error("Mê Đắm Truyện：未能解析章节 ID");

            const res = await Network.get(
                this.baseUrl + "/wp-json/wp/v2/posts/" + pid,
                {
                    "User-Agent": this.UA,
                    "Accept": "application/json",
                    "Referer": url
                }
            );
            if (res.status !== 200) throw __wbHttpErr(res);
            let data = null;
            try {
                data = JSON.parse(res.body);
            } catch (e) {
                throw new Error("Mê Đắm Truyện：章节内容解析失败");
            }
            const content = (data && data.content && data.content.rendered) ? data.content.rendered : "";
            const images = [];
            const seen = {};
            const re = /<img[^>]+src=["']([^"']+)["']/gi;
            let m;
            while ((m = re.exec(content)) !== null) {
                let u = m[1].replace(/&amp;/g, "&");
                if (!/\.(jpg|jpeg|png|webp|gif|avif)(\?|#|$)/i.test(u)) continue;
                u = this.fixImg(u);
                if (!u || seen[u]) continue;
                seen[u] = true;
                images.push(u);
            }
            if (images.length === 0) throw new Error("Mê Đắm Truyện：未能解析到章节图片");
            return { images: images };
        },

        onImageLoad: (url) => ({
            url: url,
            headers: {
                "User-Agent": this.UA,
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                "Referer": this.baseUrl + "/"
            }
        }),

        onThumbnailLoad: (url) => ({
            url: url,
            headers: {
                "User-Agent": this.UA,
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                "Referer": this.baseUrl + "/"
            }
        }),

        link: {
            domains: ["saytongtaii.site", "www.saytongtaii.site", "medamtruyen.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/saytongtaii\.site(\/[^?#]+)/i) ||
                    String(url || "").match(/medamtruyen\.com(\/[^?#]+)/i);
                if (!m) return null;
                return this.toPath(m[1]);
            }
        }
    };
}
