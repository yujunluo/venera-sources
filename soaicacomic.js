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

class SoaiCaComic extends ComicSource {
    name = "Soái Ca Comic";

    key = "soaicacomic";

    version = "1.0.0";

    minAppVersion = "1.4.0";

    tags = ["A级", "综合", "直连"];

    url = "https://yujunluo.github.io/venera-sources/soaicacomic.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://soaicacomic2.top";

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

    async getHtml(url, referer) {
        const res = await Network.get(url, this.headers(referer));
        if (res.status !== 200) throw __wbHttpErr(res);
        return res.body || "";
    }

    parseCards(html) {
        const src = String(html || "");
        const comics = [];
        const seen = {};
        const parts = src.split(/<div class="col-md-3 col-xs-6 comic-item[^"]*">/);
        for (let i = 1; i < parts.length; i++) {
            const b = parts[i];
            const am = b.match(/<a[^>]*href=["']?([^"'\s>]*\/truyen-tranh\/[^"'\s>]+)["']?[^>]*>/);
            if (!am) continue;
            const path = this.toPath(am[1]);
            if (!path || seen[path]) continue;
            let title = "";
            const ttm = am[0].match(/\btitle=["']([^"']*)["']/);
            if (ttm) title = this.clean(ttm[1]);
            if (!title) {
                const hm = b.match(/<h3[^>]*class=["']?comic-title[^>]*>([\s\S]*?)<\/h3>/);
                if (hm) title = this.clean(hm[1]);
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

    parseListCards(html) {
        const src = String(html || "");
        const comics = [];
        const seen = {};
        const parts = src.split(/<li class="position-relative[^"]*">/);
        for (let i = 1; i < parts.length; i++) {
            const b = parts[i];
            const tm = b.match(/<p[^>]*class=["']?super-title[^>]*>[\s\S]*?<a[^>]*href=["']?([^"'\s>]*\/truyen-tranh\/[^"'\s>]+)["']?[^>]*>([\s\S]*?)<\/a>/);
            if (!tm) continue;
            const path = this.toPath(tm[1]);
            if (!path || seen[path]) continue;
            const title = this.clean(tm[2]);
            if (!title) continue;
            let cover = "";
            const im = b.match(/<img[^>]*>/);
            if (im) {
                const sm = im[0].match(/\bsrc=["']?([^"'\s>]+)/);
                if (sm) cover = sm[1];
            }
            if (!cover) continue;
            if (cover.indexOf("//") === 0) cover = "https:" + cover;
            seen[path] = true;
            comics.push(new Comic({ id: path, title: title, cover: cover }));
        }
        return comics;
    }

    maxPageOf(html) {
        const src = String(html || "");
        let max = 0;
        const nm = src.match(/Trang\s*\d+\s*\/\s*(\d+)/);
        if (nm) max = parseInt(nm[1], 10) || 0;
        if (max === 0) {
            const re = /\/page\/(\d+)\//g;
            let m;
            while ((m = re.exec(src)) !== null) {
                const n = parseInt(m[1], 10);
                if (n > max) max = n;
            }
        }
        return max;
    }

    makeGenreTab(slug, title) {
        return {
            title: title,
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                if (p > 1) return { comics: [], maxPage: 1 };
                const html = await this.getHtml(this.baseUrl + "/the-loai/" + slug + "/");
                const comics = this.parseListCards(html);
                return { comics: comics, maxPage: 1 };
            }
        };
    }

    explore = [
        {
            title: "Mới cập nhật",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const url = p === 1 ? (this.baseUrl + "/") : (this.baseUrl + "/page/" + p + "/");
                const html = await this.getHtml(url);
                const comics = this.parseCards(html);
                let mx = this.maxPageOf(html);
                if (mx === 0) mx = 21;
                return { comics: comics, maxPage: Math.max(mx, comics.length > 0 ? p : 1) };
            }
        },
        {
            title: "Tất cả truyện",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const url = p === 1 ? (this.baseUrl + "/danh-sach-truyen/") : (this.baseUrl + "/danh-sach-truyen/page/" + p + "/");
                const html = await this.getHtml(url);
                const comics = this.parseListCards(html);
                let mx = this.maxPageOf(html);
                if (mx === 0) mx = 21;
                return { comics: comics, maxPage: Math.max(mx, comics.length > 0 ? p : 1) };
            }
        },
        this.makeGenreTab("manhua", "Manhua"),
        this.makeGenreTab("manhwa", "Manhwa"),
        this.makeGenreTab("hien-dai", "Hiện Đại"),
        this.makeGenreTab("ngon-tinh", "Ngôn Tình"),
        this.makeGenreTab("xuyen-khong", "Xuyên Không"),
        this.makeGenreTab("huyen-huyen", "Huyền Huyễn"),
        this.makeGenreTab("do-thi", "Đô Thị"),
        this.makeGenreTab("trong-sinh", "Trọng Sinh"),
        this.makeGenreTab("hoc-duong", "Học Đường"),
        this.makeGenreTab("ngot-sung", "Ngọt Sủng")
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
                throw new Error("Soái Ca Comic：搜索响应解析失败");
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
            let tm = html.match(/<h2[^>]*class=["']?info-title["']?[^>]*>([\s\S]*?)<\/h2>/);
            if (tm) title = this.clean(tm[1]);
            if (!title) {
                tm = html.match(/<title>([^<]*)/);
                if (tm) title = this.clean(tm[1]).split("—")[0].split("|")[0].trim();
            }

            let cover = "";
            const idx = html.indexOf("info-title");
            const head = idx > 0 ? html.slice(Math.max(0, idx - 2500), idx) : html.slice(0, 8000);
            const ims = head.match(/<img[^>]*>/g) || [];
            for (let i = 0; i < ims.length; i++) {
                if (!/img-thumbnail/.test(ims[i])) continue;
                const sm = ims[i].match(/\bsrc=["']?([^"'\s>]+)/);
                if (sm) {
                    cover = sm[1];
                    break;
                }
            }
            if (!cover) {
                const om = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i);
                if (om) cover = om[1];
            }
            if (cover.indexOf("//") === 0) cover = "https:" + cover;

            let author = "";
            const am = html.match(/<strong>\s*Tác giả:\s*<\/strong>([\s\S]{0,300}?)<br/);
            if (am) {
                const t = this.clean(am[1]);
                if (t && t.indexOf("Đang cập nhật") < 0) author = t;
            }

            let status = "";
            const sm2 = html.match(/<span[^>]*class=["']?comic-stt["']?[^>]*>([\s\S]*?)<\/span>/);
            if (sm2) status = this.clean(sm2[1]);

            const genres = [];
            const gm = html.match(/<div[^>]*class=["']?tags[^>]*>([\s\S]*?)<\/div>/);
            if (gm) {
                const re = /<a[^>]*>([\s\S]*?)<\/a>/g;
                let m;
                while ((m = re.exec(gm[1])) !== null) {
                    const g = this.clean(m[1]);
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
                    if (t) arr.push(t);
                }
                desc = arr.length ? arr.join("\n\n") : this.clean(dm[1]);
            }
            if (!desc) {
                const om = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)/i);
                if (om) desc = this.clean(om[1]);
            }

            const chapterList = [];
            const chapterSeen = {};
            const ti = html.indexOf("chapter-table");
            if (ti >= 0) {
                const te = html.indexOf("</table>", ti);
                const seg = te > ti ? html.slice(ti, te) : html.slice(ti, ti + 200000);
                const re = /<a[^>]*href=["']?([^"'\s>]+)["']?[^>]*>([\s\S]*?)<\/a>/g;
                let m;
                while ((m = re.exec(seg)) !== null) {
                    const tag = m[0];
                    if (!/text-capitalize/.test(tag)) continue;
                    const pth = this.toPath(m[1]);
                    if (!pth || chapterSeen[pth]) continue;
                    let name = "";
                    const nm = m[2].match(/<span[^>]*class=["']?hidden-sm hidden-xs["']?[^>]*>([\s\S]*?)<\/span>/);
                    if (nm) name = this.clean(nm[1]);
                    if (!name) name = this.clean(m[2]);
                    if (!name) name = pth;
                    chapterSeen[pth] = true;
                    chapterList.push([pth, name]);
                }
            }
            if (chapterList.length === 0) throw new Error("Soái Ca Comic：未能解析到章节列表");
            chapterList.sort((a, b) => {
                const na = parseInt((a[0].match(/chap-(\d+)/i) || [0, 0])[1], 10) || 0;
                const nb = parseInt((b[0].match(/chap-(\d+)/i) || [0, 0])[1], 10) || 0;
                return na - nb;
            });
            const chapters = new Map();
            for (let i = 0; i < chapterList.length; i++) chapters.set(chapterList[i][0], chapterList[i][1]);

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
            const pm = html.match(/data-postid=["']?(\d+)/i) || html.match(/"postId"\s*:\s*"?(\d+)/);
            if (pm) pid = pm[1];
            if (!pid) throw new Error("Soái Ca Comic：未能解析章节 ID");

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
                throw new Error("Soái Ca Comic：章节内容解析失败");
            }
            const content = (data && data.content && data.content.rendered) ? data.content.rendered : "";
            const images = [];
            const seen = {};
            const re = /<img[^>]+src=["']([^"']+)["']/gi;
            let m;
            while ((m = re.exec(content)) !== null) {
                let u = m[1].replace(/&amp;/g, "&");
                if (u.indexOf("//") === 0) u = "https:" + u;
                if (u.charAt(0) === "/") u = this.baseUrl + u;
                if (!/\.(jpg|jpeg|png|webp|gif|avif)(\?|#|$)/i.test(u)) continue;
                if (seen[u]) continue;
                seen[u] = true;
                images.push(u);
            }
            if (images.length === 0) throw new Error("Soái Ca Comic：未能解析到章节图片");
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
            domains: ["soaicacomic2.top", "www.soaicacomic2.top", "soaicacomic.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/soaicacomic2\.top(\/[^?#]+)/i);
                if (!m) return null;
                return this.toPath(m[1]);
            }
        }
    };
}
