/**
 * 漫画堂 / MangaToon (h5.mangatoon.mobi / sg.mangatoon.mobi) Venera 漫画源
 * 版本: 1.0.0
 * 协议说明:
 *   旧桌面端 mangatoon.mobi/cn/genre/hot 已下线(404)，现统一走官方移动端 H5 与签名 API：
 *   - Web H5 端: https://h5.mangatoon.mobi
 *   - 签名 API:  https://sg.mangatoon.mobi (MD5(path + sortedQuery + SIGN_KEY))
 *   - 高清图床:  https://cn-c-pic.mangatoon.mobi / https://cn-e-pic.mangatoon.mobi
 *     (/encrypted/*.webp 映射为 /watermark/*.jpg，国内直连与代理双通道高速直出 800x1131 干净原图)
 *   - 免费章节优先过滤展示；遇到付费锁定章节明确提示“该章节在漫画堂源站为付费锁定章节”。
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
        return "源站接口鉴权异常（HTTP 401，该站无需注册登录）：签名参数或时间戳校验异常，请刷新重试" + suffix;
    }
    if (isCfChallenge && (status === 403 || status === 503)) {
        return "触发网站 Cloudflare 人机验证拦截（并非需要登录账号）：请切换网络或代理节点后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被源站拒绝（HTTP 403）：可能是当前节点受限或触发防爬拦截，建议切换直连或代理节点" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在源站不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁触发漫画堂接口限流（HTTP 429），请稍候几秒再试" + suffix;
    }
    if (status >= 500) {
        return "漫画堂源站服务器暂时故障或维护中（HTTP " + status + "），请稍后重试" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到漫画堂服务器，请检查网络设置" + suffix;
    }
    return "请求漫画堂源站失败（HTTP " + status + "），请稍后重试" + suffix;
}

class MangaToon extends ComicSource {
    name = "漫画堂";

    key = "mangatoon";

    version = "1.0.0";

    minAppVersion = "1.4.0";

    tags = ["A级", "国漫", "直连"];

    url = "https://yujunluo.github.io/venera-sources/mangatoon.js";

    H5_HOST = "https://h5.mangatoon.mobi";

    API_HOST = "https://sg.mangatoon.mobi";

    IMG_HOST = "https://cn-e-pic.mangatoon.mobi";

    SIGN_KEY = "66c10a61bd916c23f3b33810d3785d17";

    PAGE_SIZE = 18;

    UA = "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";

    apiHeaders() {
        return {
            "User-Agent": this.UA,
            "Accept": "application/json, text/plain, */*",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Origin": this.H5_HOST,
            "Referer": this.H5_HOST + "/",
        };
    }

    imageHeaders() {
        return {
            "User-Agent": this.UA,
            "Accept": "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
            "Referer": this.H5_HOST + "/",
        };
    }

    normalizePosterUrl(rawUrl, fallbackPath) {
        let u = String(rawUrl || "").trim();
        if (!u && fallbackPath) {
            const p = String(fallbackPath).trim().replace(/^\/+/, "");
            if (p) u = this.IMG_HOST + "/" + p;
        }
        if (!u) return "";
        if (u.startsWith("//")) u = "https:" + u;
        else if (u.startsWith("/")) u = this.IMG_HOST + u;
        u = u
            .replace(/^http:\/\//i, "https://")
            .replace(/\.e\.pic\./gi, "-e-pic.")
            .replace(/\.c\.pic\./gi, "-c-pic.")
            .replace(/\.(jpg|jpeg|png|webp)-poster[^?#]*/i, ".$1")
            .replace(/\.webp(\?.*)?$/i, ".jpg$1");
        return u;
    }

    normalizePictureUrl(rawUrl) {
        let u = String(rawUrl || "").trim();
        if (!u) return "";
        if (u.startsWith("//")) u = "https:" + u;
        u = u
            .replace(/^http:\/\//i, "https://")
            .replace(/\.e\.pic\./gi, "-e-pic.")
            .replace(/\.c\.pic\./gi, "-c-pic.")
            .replace("/encrypted/", "/watermark/")
            .replace(/\.webp(\?.*)?$/i, ".jpg$1");
        return /^https?:\/\//i.test(u) ? u : "";
    }

    cleanComicId(value) {
        const s = String(value == null ? "" : value).trim();
        if (/^\d+$/.test(s)) return s;
        const mWatch = s.match(/\/(?:cartoons\/)?watch\/(\d+)\/\d+/i);
        if (mWatch) return mWatch[1];
        const mDetail = s.match(/(?:content_id=|\/detail\/)(\d+)/i);
        if (mDetail) return mDetail[1];
        const mAny = s.match(/(?:^|\/)(\d+)(?:[-/?#]|$)/);
        if (mAny) return mAny[1];
        throw new Error("无效的漫画堂作品 ID: " + s);
    }

    cleanEpId(value) {
        const s = String(value == null ? "" : value).trim();
        if (/^\d+$/.test(s)) return s;
        const mWatch = s.match(/\/(?:cartoons\/)?watch\/\d+\/(\d+)/i);
        if (mWatch) return mWatch[1];
        const mTail = s.match(/(\d+)(?:[/?#].*)?$/);
        if (mTail) return mTail[1];
        throw new Error("无效的漫画堂章节 ID: " + s);
    }

    formatUnixDate(ts) {
        const n = Number(ts || 0);
        if (!Number.isFinite(n) || n <= 0) return "";
        const ms = n > 1e12 ? n : n * 1000;
        const d = new Date(ms);
        if (Number.isNaN(d.getTime())) return "";
        const pad = (v) => (v < 10 ? "0" + v : String(v));
        return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
    }

    buildSignedUrl(path, extraParams) {
        const qMap = {
            "_": String(Math.floor(Date.now() / 1000)),
            "_language": "cn",
            "_platform": "web",
            "_preference": "girl",
            "_v": "3.07.00",
            "_webp": "false",
        };
        if (extraParams && typeof extraParams === "object") {
            for (const k of Object.keys(extraParams)) {
                const v = extraParams[k];
                if (v !== null && v !== undefined && v !== "") {
                    qMap[k] = String(v);
                }
            }
        }
        const pairs = [];
        for (const k of Object.keys(qMap)) {
            pairs.push([encodeURIComponent(k), encodeURIComponent(String(qMap[k]))]);
        }
        pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
        const query = pairs.map(p => p[0] + "=" + p[1]).join("&");
        const signInput = path + query + this.SIGN_KEY;
        const sign = Convert.hexEncode(Convert.md5(Convert.encodeUtf8(signInput)));
        return this.API_HOST + path + "?sign=" + sign + "&" + query;
    }

    async apiRequest(path, params, allowBusinessError) {
        const url = this.buildSignedUrl(path, params);
        let res = await Network.get(url, this.apiHeaders());
        if (res.status === 429) {
            await new Promise(resolve => setTimeout(resolve, 1100));
            res = await Network.get(this.buildSignedUrl(path, params), this.apiHeaders());
        }
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        if (typeof res.body !== "string" || !res.body.trim()) {
            throw new Error("漫画堂接口返回空响应，请稍后重试");
        }
        let json;
        try {
            json = JSON.parse(res.body);
        } catch (e) {
            throw new Error("漫画堂接口返回非 JSON 数据，请稍后重试");
        }
        if (!allowBusinessError && json && json.status === "error") {
            if (Number(json.error_code) === -3001) {
                throw new Error("该章节在漫画堂源站为付费锁定章节");
            }
            const msg = String(json.message || "").trim();
            throw new Error(msg ? ("漫画堂接口错误：" + msg) : "漫画堂接口返回异常状态，请稍后重试");
        }
        return json;
    }

    isCartoonItem(item) {
        if (!item || typeof item !== "object") return false;
        if (item.is_deleted === true) return false;
        const t = item.content_type != null ? Number(item.content_type) : (item.type != null ? Number(item.type) : 1);
        return t === 1;
    }

    parseComicItem(item) {
        if (!this.isCartoonItem(item)) return null;
        const rawId = item.content_id != null ? item.content_id : item.id;
        if (rawId == null) return null;
        const id = String(rawId).trim();
        if (!/^\d+$/.test(id)) return null;

        const title = String(item.title || "").trim();
        if (!title) return null;

        const cover = this.normalizePosterUrl(
            item.image_url_without_superscript || item.image_url || item.big_image_url,
            item.image_path || item.big_image_path
        );
        if (!cover) return null;

        let sub = "";
        if (item.author && typeof item.author === "object" && item.author.name) {
            sub = String(item.author.name).trim();
        } else if (typeof item.subtitle === "string" && item.subtitle.trim()) {
            sub = item.subtitle.trim();
        } else if (typeof item.category_name === "string" && item.category_name.trim()) {
            sub = item.category_name.trim();
        } else if (Number(item.open_episodes_count) > 0) {
            sub = (item.is_end ? "完结 · " : "更新至 ") + Number(item.open_episodes_count) + " 话";
        }

        const tags = [];
        if (Array.isArray(item.tags)) {
            for (const tg of item.tags) {
                const name = typeof tg === "string" ? tg.trim() : String(tg?.name || "").trim();
                if (name && !tags.includes(name)) tags.push(name);
            }
        }
        if (!tags.length && typeof item.category_name === "string" && item.category_name.trim()) {
            tags.push(item.category_name.trim());
        }

        const desc = String(item.content_description || item.description || sub || "").trim();

        return new Comic({
            id: id,
            title: title,
            subtitle: sub,
            subTitle: sub,
            cover: cover,
            tags: tags.slice(0, 5),
            description: desc,
        });
    }

    parseComicArray(arr) {
        if (!Array.isArray(arr)) return [];
        const list = [];
        const seen = new Set();
        for (const item of arr) {
            const c = this.parseComicItem(item);
            if (c && !seen.has(c.id)) {
                seen.add(c.id);
                list.push(c);
            }
        }
        return list;
    }

    async loadComicList(extraParams, page) {
        const p = Math.max(1, Number(page) || 1);
        const json = await this.apiRequest("/api/content/list", {
            type: "1",
            page: String(p - 1),
            ...(extraParams || {}),
        });
        const rawArr = Array.isArray(json?.data) ? json.data : [];
        const comics = this.parseComicArray(rawArr);
        return {
            comics: comics,
            maxPage: rawArr.length >= this.PAGE_SIZE ? p + 1 : p,
        };
    }

    explore = [
        {
            title: "人气热门",
            type: "multiPageComicList",
            load: async (page) => this.loadComicList({ order: "hot" }, page),
        },
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async (page) => this.loadComicList({ order: "new" }, page),
        },
        {
            title: "精选推荐",
            type: "singlePageWithMultiPart",
            load: async () => {
                const result = {};
                const pickedSingle = [];
                const seenSingle = new Set();
                try {
                    const sug = await this.apiRequest("/api/homepage/suggestions", {});
                    const sections = Array.isArray(sug?.data) ? sug.data : [];
                    for (const sec of sections) {
                        const secTitle = String(sec?.list_title || sec?.title || "").trim();
                        const items = Array.isArray(sec?.items) ? sec.items : (Array.isArray(sec?.contents) ? sec.contents : []);
                        const comics = this.parseComicArray(items);
                        if (!comics.length) continue;
                        if (comics.length >= 2 && secTitle) {
                            result[secTitle] = comics;
                        } else {
                            for (const c of comics) {
                                if (!seenSingle.has(c.id)) {
                                    seenSingle.add(c.id);
                                    pickedSingle.push(c);
                                }
                            }
                        }
                    }
                } catch (e) {
                    // 精选分区降级由热门列表兜底
                }
                if (pickedSingle.length > 0) {
                    result["编辑精选"] = pickedSingle;
                }
                const hotRes = await this.loadComicList({ order: "hot" }, 1);
                if (hotRes.comics.length > 0) {
                    result["热门连载"] = hotRes.comics;
                }
                return result;
            },
        },
    ];

    category = {
        title: "漫画堂",
        parts: [
            {
                name: "题材分类",
                type: "fixed",
                itemType: "category",
                categories: [
                    "全部", "恋爱", "校园", "彩虹", "古风", "热血",
                    "穿越", "总裁", "完结", "悬疑", "魔幻", "武侠仙侠",
                ],
                categoryParams: [
                    "", "8", "2", "9", "11", "7",
                    "12", "17", "32", "19", "6", "26",
                ],
            },
        ],
        enableRankingPage: true,
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const order = (options && options[0]) || "hot";
            const tagId = param != null ? String(param).trim() : "";
            const queryParams = { order: order };
            if (tagId && category !== "全部") {
                queryParams.tag_id = tagId;
            }
            return this.loadComicList(queryParams, page);
        },
        optionList: [
            {
                options: [
                    "hot-最热排序",
                    "new-最新排序",
                ],
            },
        ],
        ranking: {
            options: [
                "hot-人气热门榜",
                "new-最新上架榜",
                "32-完结精品榜",
            ],
            load: async (option, page) => {
                const opt = String(option || "hot").trim();
                if (opt === "32") {
                    return this.loadComicList({ tag_id: "32", order: "hot" }, page);
                }
                return this.loadComicList({ order: opt === "new" ? "new" : "hot" }, page);
            },
        },
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = Math.max(1, Number(page) || 1);
            const sort = (options && options[0]) || "default";

            const baseParams = {
                word: kw,
                type: "1",
                page: String(p - 1),
            };
            if (sort === "hot" || sort === "new") {
                baseParams.order = sort;
            }

            const firstJson = await this.apiRequest("/api/content/list", baseParams);
            let rawArr = Array.isArray(firstJson?.data) ? firstJson.data : [];
            let comics = this.parseComicArray(rawArr);

            // 漫画堂搜索接口部分通用词（如“恋爱”）仅在省略 type 参数的全局索引中返回混合结果，此处自动回退并严格过滤漫画(type===1)
            if (comics.length === 0) {
                const fallbackParams = {
                    word: kw,
                    page: String(p - 1),
                };
                if (sort === "hot" || sort === "new") {
                    fallbackParams.order = sort;
                }
                const fbJson = await this.apiRequest("/api/content/list", fallbackParams);
                rawArr = Array.isArray(fbJson?.data) ? fbJson.data : [];
                comics = this.parseComicArray(rawArr);
            }

            return {
                comics: comics,
                maxPage: (comics.length > 0 && rawArr.length >= this.PAGE_SIZE) ? p + 1 : p,
            };
        },
        optionList: [
            {
                label: "排序",
                options: [
                    "default-综合匹配",
                    "hot-最热优先",
                    "new-最新优先",
                ],
            },
        ],
    };

    comic = {
        idMatch: "^\\d+$",
        link: {
            domains: [
                "h5.mangatoon.mobi",
                "mangatoon.mobi",
            ],
            linkToId: (url) => {
                try {
                    return this.cleanComicId(url);
                } catch (e) {
                    return null;
                }
            },
        },

        loadInfo: async (id) => {
            const cid = this.cleanComicId(id);
            const [detailJson, epJson] = await Promise.all([
                this.apiRequest("/api/content/detail", { id: cid }),
                this.apiRequest("/api/content/episodes", { id: cid }),
            ]);

            const detail = detailJson?.data;
            if (!detail || typeof detail !== "object") {
                throw new Error("未获取到漫画详情，该作品可能已下架");
            }
            if (detail.is_deleted === true || detail.is_blocked === true) {
                throw new Error("该作品已被原站屏蔽或下架，暂无可用章节");
            }
            if (detail.type != null && Number(detail.type) !== 1) {
                throw new Error("该条目在漫画堂为小说或非漫画作品，暂无可用章节");
            }

            const title = String(detail.title || "").trim();
            if (!title) {
                throw new Error("漫画标题缺失，源站数据结构可能已变化");
            }

            const cover = this.normalizePosterUrl(
                detail.image_url_without_superscript || detail.image_url || detail.big_image_url,
                detail.image_path || detail.big_image_path
            );
            if (!cover) {
                throw new Error("漫画封面缺失，源站数据结构可能已变化");
            }

            const bigCover = this.normalizePosterUrl(detail.big_image_url, detail.big_image_path);
            const author = String(detail.author?.name || "").trim();
            const categoryName = String(detail.category_name || "").trim();

            const rawEps = Array.isArray(epJson?.data) ? epJson.data.slice() : [];
            rawEps.sort((a, b) => (Number(a?.weight) || 0) - (Number(b?.weight) || 0));

            const freeEps = rawEps.filter(ep => ep && ep.id != null && !ep.is_fee);
            const paidCount = rawEps.length - freeEps.length;

            if (rawEps.length === 0) {
                throw new Error("该作品暂无可用章节");
            }
            if (freeEps.length === 0) {
                throw new Error("暂无可用章节：该章节在漫画堂源站为付费锁定章节");
            }

            const chapters = new Map();
            for (let i = 0; i < freeEps.length; i++) {
                const ep = freeEps[i];
                const epId = String(ep.id).trim();
                if (!epId) continue;
                const epTitle = String(ep.title || ("第" + (i + 1) + "话")).replace(/\s+/g, " ").trim();
                if (!chapters.has(epId)) {
                    chapters.set(epId, epTitle || ("第" + (i + 1) + "话"));
                }
            }
            if (chapters.size === 0) {
                throw new Error("该作品暂无可用章节");
            }

            const tags = {};
            if (author) tags["作者"] = [author];
            if (categoryName) tags["分类"] = [categoryName];
            if (Array.isArray(detail.tags)) {
                const tagNames = detail.tags
                    .map(t => String(t?.name || "").trim())
                    .filter(Boolean);
                if (tagNames.length) tags["题材"] = tagNames;
            }
            const statusArr = [detail.is_end ? "已完结" : "连载中"];
            if (paidCount > 0) {
                statusArr.push("免费可读 " + chapters.size + "/" + rawEps.length + " 话");
            } else {
                statusArr.push("全本免费 " + chapters.size + " 话");
            }
            tags["状态"] = statusArr;

            let description = String(detail.content_description || detail.description || "").trim();
            if (paidCount > 0) {
                const feeNote = "【阅读提示】本作品共 " + rawEps.length + " 话，已为您优先展示全部 " + chapters.size + " 话免费章节（其余 " + paidCount + " 话在漫画堂源站为付费锁定章节）。";
                description = description ? (description + "\n\n" + feeNote) : feeNote;
            }

            let recommend = [];
            try {
                const recJson = await this.apiRequest("/api/content/alsoLikes", { id: cid });
                recommend = this.parseComicArray(recJson?.data).filter(c => c.id !== cid);
            } catch (e) {
                recommend = [];
            }

            const thumbnails = (bigCover && bigCover !== cover) ? [cover, bigCover] : [cover];
            const stars = (typeof detail.score === "number" && Number.isFinite(detail.score) && detail.score > 0)
                ? Number(detail.score.toFixed(2))
                : undefined;
            const likesCount = (typeof detail.like_count === "number" && Number.isInteger(detail.like_count) && detail.like_count >= 0)
                ? detail.like_count
                : undefined;
            const commentCount = (typeof detail.comment_count === "number" && Number.isInteger(detail.comment_count) && detail.comment_count >= 0)
                ? detail.comment_count
                : undefined;

            return new ComicDetails({
                title: title,
                subtitle: author || categoryName,
                cover: cover,
                description: description,
                tags: tags,
                chapters: chapters,
                isFavorite: false,
                subId: cid,
                thumbnails: thumbnails,
                recommend: recommend,
                updateTime: this.formatUnixDate(detail.updated_at),
                likesCount: likesCount,
                commentCount: commentCount,
                stars: stars,
                url: this.H5_HOST + "/cartoons/detail/" + cid + "?_language=cn",
            });
        },

        loadEp: async (comicId, epId) => {
            const eid = this.cleanEpId(epId);
            const picJson = await this.apiRequest(
                "/api/cartoons/pictures",
                { id: eid, close_wait_free_tooltip: "true" },
                true
            );

            if (picJson && (Number(picJson.error_code) === -3001 || picJson.is_need_buy === true)) {
                throw new Error("该章节在漫画堂源站为付费锁定章节");
            }
            if (picJson && picJson.status === "error") {
                const errMsg = String(picJson.message || "").trim();
                if (/付费|购买|解锁|金币|点券|buy|coin|fee|lock/i.test(errMsg)) {
                    throw new Error("该章节在漫画堂源站为付费锁定章节");
                }
                throw new Error(errMsg ? ("加载章节失败：" + errMsg) : "该章节在漫画堂源站为付费锁定章节");
            }

            const rawPics = Array.isArray(picJson?.data) ? picJson.data : [];
            const images = [];
            for (const item of rawPics) {
                const rawUrl = typeof item === "string" ? item : item?.url;
                const cleanUrl = this.normalizePictureUrl(rawUrl);
                if (cleanUrl) images.push(cleanUrl);
            }

            if (images.length === 0) {
                if (picJson && (Number(picJson.price) > 0 || picJson.can_ad_unlock === true)) {
                    throw new Error("该章节在漫画堂源站为付费锁定章节");
                }
                throw new Error("漫画堂未返回该章节的可阅读图片，可能该章节在漫画堂源站为付费锁定章节");
            }

            return { images: images };
        },

        onImageLoad: (url, comicId, epId) => ({
            headers: this.imageHeaders(),
        }),

        onThumbnailLoad: (url) => ({
            headers: this.imageHeaders(),
        }),
    };
}
