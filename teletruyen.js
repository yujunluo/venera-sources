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

class TeleTruyen extends ComicSource {
    name = "Tè Le Truyện";

    key = "teletruyen";

    version = "1.0.0";

    minAppVersion = "1.4.0";

    tags = ["A级", "18+", "直连"];

    url = "https://yujunluo.github.io/venera-sources/teletruyen.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://teletruyen.com";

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

    absUrl(u) {
        let s = String(u || "").trim().replace(/^["']|["']$/g, "");
        if (!s) return "";
        if (s.indexOf("//") === 0) return "https:" + s;
        if (s.charAt(0) === "/") return this.baseUrl + s;
        return s;
    }

    fixImg(u) {
        let s = this.absUrl(u);
        // 站内已废弃的旧图床，与网页端 retryMirror 一致回退到 imgx.online
        s = s.replace(/^https?:\/\/(?:www\.)?(?:imgvip\.site|anhtruyen\.site|imgmoi\.store)\//i, "https://imgx.online/");
        return s;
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
        const parts = src.split(/<div class="comic-item"/);
        for (let i = 1; i < parts.length; i++) {
            const b = parts[i];
            const am = b.match(/<a[^>]*href=["'](https:\/\/teletruyen\.com\/[^"']+)["'][^>]*title=["']([^"']*)["']/);
            if (!am) continue;
            const path = this.toPath(am[1]);
            if (!path || seen[path]) continue;
            const title = this.clean(am[2]);
            if (!title) continue;
            let cover = "";
            const dm = b.match(/\bdata-src=["']([^"']+)["']/);
            if (dm) cover = dm[1];
            if (!cover) {
                const sm = b.match(/\bsrc=["']([^"']+)["']/);
                if (sm) cover = sm[1];
            }
            if (!cover || cover.indexOf("thumb-default") >= 0) continue;
            seen[path] = true;
            comics.push(new Comic({ id: path, title: title, cover: this.absUrl(cover) }));
        }
        return comics;
    }

    maxPageOf(html) {
        const nm = String(html || "").match(/Trang\s*\d+\s*\/\s*(\d+)/);
        return nm ? (parseInt(nm[1], 10) || 0) : 0;
    }

    makeListTab(path, title) {
        return {
            title: title,
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const html = await this.getHtml(this.baseUrl + path + (path.indexOf("?") >= 0 ? "&" : "?") + "page=" + p);
                const comics = this.parseCards(html);
                const mx = this.maxPageOf(html);
                return { comics: comics, maxPage: Math.max(mx, comics.length > 0 ? p : 1) };
            }
        };
    }

    explore = [
        this.makeListTab("/danh-sach/truyen-moi-cap-nhat", "Mới cập nhật"),
        this.makeListTab("/danh-sach/truyen-hot", "Truyện hot"),
        this.makeListTab("/danh-sach/xem-nhieu", "Xem nhiều"),
        this.makeListTab("/the-loai/manhwa", "Manhwa"),
        this.makeListTab("/the-loai/manhua", "Manhua"),
        this.makeListTab("/the-loai/ngon-tinh", "Ngôn Tình"),
        this.makeListTab("/the-loai/romance", "Romance"),
        this.makeListTab("/the-loai/drama", "Drama"),
        this.makeListTab("/the-loai/hien-dai", "Hiện Đại")
    ];

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            const p = Math.max(1, Number(page) || 1);
            if (!kw) return { comics: [], maxPage: 1 };
            const html = await this.getHtml(
                this.baseUrl + "/tim-kiem-nang-cao?keyword=" + encodeURIComponent(kw) + "&page=" + p
            );
            const comics = this.parseCards(html);
            const mx = this.maxPageOf(html);
            return { comics: comics, maxPage: Math.max(mx, comics.length > 0 ? p : 1) };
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
                if (tm) title = this.clean(tm[1]).split("—")[0].split(" - ")[0].trim();
            }

            let cover = "";
            const om = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i);
            if (om) cover = om[1];
            if (!cover) {
                const im = html.match(/<img[^>]*class=["']?img-thumbnail[^>]*\bsrc=["']?([^"'\s>]+)/);
                if (im) cover = im[1];
            }
            cover = this.absUrl(cover);

            let author = "";
            const am = html.match(/<strong>\s*Tác giả:\s*<\/strong>([\s\S]{0,400}?)<\/span>/);
            if (am) {
                const t = this.clean(am[1]);
                if (t && t.indexOf("Đang cập nhật") < 0) author = t;
            }

            let status = "";
            const sm = html.match(/<span[^>]*class=["']?comic-stt["']?[^>]*>([\s\S]*?)<\/span>/);
            if (sm) status = this.clean(sm[1]);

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
            const dm = html.match(/<div[^>]*class=["']?hide-long-text[^>]*>([\s\S]*?)(?:<div[^>]*class=["']?hide-long-text-shadow|<\/div>)/);
            if (dm) desc = this.clean(dm[1]);
            if (!desc) {
                const mm = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)/i);
                if (mm) desc = this.clean(mm[1]);
            }

            const chapters = new Map();
            const hi = html.indexOf('id="danh-sach-chuong"');
            const base = hi >= 0 ? hi : 0;
            const ti = html.indexOf("<table", base);
            if (ti >= 0) {
                const te = html.indexOf("</table>", ti);
                const seg = te > ti ? html.slice(ti, te) : html.slice(ti, ti + 300000);
                const re = /<a[^>]*href=["']?([^"'\s>]+)["']?[^>]*>([\s\S]*?)<\/a>/g;
                let m;
                while ((m = re.exec(seg)) !== null) {
                    if (!/text-capitalize/.test(m[0])) continue;
                    if (m[1].indexOf("/chuong-") < 0) continue;
                    const pth = this.toPath(m[1]);
                    if (!pth || chapters.has(pth)) continue;
                    let name = "";
                    const nm = m[2].match(/<span[^>]*class=["']?hidden-sm hidden-xs["']?[^>]*>([\s\S]*?)<\/span>/);
                    if (nm) name = this.clean(nm[1]);
                    if (!name) name = this.clean(m[2]);
                    if (!name) name = pth;
                    chapters.set(pth, name);
                }
            }
            if (chapters.size === 0) throw new Error("Tè Le Truyện：未能解析到章节列表");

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

            const images = [];
            const seen = {};
            const re = /<img[^>]*\bid=["']?reader-page-\d+["']?[^>]*>/gi;
            let m;
            while ((m = re.exec(html)) !== null) {
                const tag = m[0];
                let u = "";
                const dm = tag.match(/\bdata-src=["']([^"']+)["']/);
                if (dm) u = dm[1];
                if (!u) {
                    const sm = tag.match(/\bsrc=["']([^"']+)["']/);
                    if (sm) u = sm[1];
                }
                if (!u) continue;
                u = this.fixImg(u.replace(/&amp;/g, "&"));
                if (u.indexOf("thumb-default") >= 0 || u.indexOf("data:image") === 0) continue;
                if (!/\.(jpg|jpeg|png|webp|gif|avif)(\?|#|$)/i.test(u)) continue;
                if (seen[u]) continue;
                seen[u] = true;
                images.push(u);
            }
            if (images.length === 0) throw new Error("Tè Le Truyện：未能解析到章节图片");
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
            domains: ["teletruyen.com", "www.teletruyen.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/teletruyen\.com(\/[^?#]+)/i);
                if (!m) return null;
                return this.toPath(m[1]);
            }
        }
    };
}
