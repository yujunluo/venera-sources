/**
 * 再漫画 (manhua.zaimanhua.com / v4api.zaimanhua.com) Venera 漫画源
 * 版本: 1.0.0
 * 支持发现（最近更新 / 人气排行）、多维分类筛选与排行榜、关键词搜索、漫画详情与高清原图阅读。
 * 免登录直连，严禁配置假登录项。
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

class Zaimanhua extends ComicSource {
    name = "再漫画";

    key = "zaimanhua";

    version = "1.0.2";

    minAppVersion = "1.4.0";

    tags = ["S级", "日漫", "中文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/zaimanhua.js";

    API_URL = "https://v4api.zaimanhua.com/app/v1";

    PC_HOST = "https://manhua.zaimanhua.com";

    MOBILE_HOST = "https://m.zaimanhua.com";

    UA = "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";

    apiHeaders(platform, referer) {
        const hdrs = {
            "User-Agent": this.UA,
            "Accept": "application/json, text/plain, */*",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": referer || (this.MOBILE_HOST + "/"),
        };
        if (platform) hdrs["Platform"] = platform;
        return hdrs;
    }

    fixUrl(u) {
        const s = String(u == null ? "" : u).trim();
        if (!s) return "";
        if (/^https?:\/\//i.test(s)) return s;
        if (s.startsWith("//")) return "https:" + s;
        if (s.startsWith("/")) return this.PC_HOST + s;
        return "https://" + s;
    }

    cleanId(val) {
        const s = String(val == null ? "" : val).trim();
        const m = s.match(/(\d+)/);
        if (!m) throw new Error("无效的再漫画 ID: " + s);
        return m[1];
    }

    formatChapterTitle(name) {
        const raw = String(name == null ? "" : name).trim();
        const m = raw.match(/^(?:连载版?)?(\d[.\d]*)([话卷])?$/);
        if (!m) return raw || "未命名章节";
        return "第" + m[1] + (m[2] || "话");
    }

    formatTimestamp(sec) {
        const n = Number(sec || 0);
        if (!Number.isFinite(n) || n <= 0) return "";
        const d = new Date(n * 1000);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        return `${y}-${m}-${day}`;
    }

    async getJson(fullUrl, platform, referer) {
        const res = await Network.get(fullUrl, this.apiHeaders(platform, referer));
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        let data;
        try {
            data = JSON.parse(res.body);
        } catch (e) {
            throw new Error("再漫画接口返回非 JSON 数据，请稍后重试");
        }
        if (data && data.errno && Number(data.errno) !== 0) {
            const msg = String(data.errmsg || "接口返回错误");
            if (/权限|等级|登录|不存在|下架/.test(msg)) {
                throw new Error("该作品已被原站屏蔽或受权限限制，暂无可用章节（" + msg + "）");
            }
            throw new Error("再漫画接口异常：" + msg);
        }
        return data;
    }

    parseListItem(item) {
        if (!item || typeof item !== "object") return null;
        const rawId = (item.comic_id != null && Number(item.comic_id) !== 0) ? item.comic_id : item.id;
        if (rawId == null || Number(rawId) === 0) return null;
        const id = String(rawId);
        const title = String(item.title || item.name || "").trim();
        if (!title) return null;
        const cover = this.fixUrl(item.cover);
        if (!cover) return null;
        const authors = String(item.authors || "").replace(/\//g, ", ").trim();
        const status = String(item.status || "").trim();
        const tags = typeof item.types === "string"
            ? item.types.split("/").map(s => s.trim()).filter(Boolean)
            : [];
        if (status && !tags.includes(status)) tags.push(status);
        const latest = String(item.last_update_chapter_name || "").trim();
        const subTitle = authors || latest || status;
        return new Comic({
            id,
            title,
            subTitle,
            cover,
            tags,
            description: latest ? `更新至：${latest}` : status,
        });
    }

    parseComicArray(arr) {
        if (!Array.isArray(arr)) return [];
        const out = [];
        const seen = new Set();
        for (const it of arr) {
            const c = this.parseListItem(it);
            if (c && !seen.has(c.id)) {
                seen.add(c.id);
                out.push(c);
            }
        }
        return out;
    }

    explore = [
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async (page) => {
                const p = page || 1;
                const json = await this.getJson(`${this.API_URL}/comic/update/list/0/${p}`);
                const comics = this.parseComicArray(json.data);
                return {
                    comics,
                    maxPage: comics.length > 0 ? p + 1 : p,
                };
            },
        },
        {
            title: "人气排行",
            type: "multiPageComicList",
            load: async (page) => {
                const p = page || 1;
                const json = await this.getJson(`${this.API_URL}/comic/rank/list?tag_id=0&by_time=3&rank_type=0&page=${p}`);
                const comics = this.parseComicArray(json.data);
                return {
                    comics,
                    maxPage: comics.length > 0 ? p + 1 : p,
                };
            },
        },
    ];

    category = {
        title: "再漫画",
        parts: [
            {
                name: "题材分类",
                type: "fixed",
                itemType: "category",
                categories: [
                    "全部", "冒险", "欢乐向", "格斗", "科幻", "爱情", "侦探", "竞技",
                    "魔法", "神鬼", "校园", "惊悚", "四格", "亲情", "百合", "秀吉",
                    "悬疑", "纯爱", "热血", "泛爱", "历史", "战争", "萌系", "宅系",
                    "治愈", "励志", "武侠", "机战", "音乐舞蹈", "美食", "职场", "西方魔幻",
                    "高清单行", "TS", "东方", "魔幻", "奇幻", "节操", "轻小说", "颜艺",
                    "搞笑", "仙侠", "舰娘", "动画", "福瑞", "生存", "日常", "画集", "其他",
                ],
                categoryParams: [
                    "0", "4", "5", "6", "7", "8", "9", "10",
                    "11", "12", "13", "14", "17", "3242", "3243", "3244",
                    "3245", "3246", "3248", "3249", "3250", "3251", "3252", "3253",
                    "3254", "3255", "3324", "3325", "3326", "3327", "3328", "3365",
                    "4459", "4518", "5077", "5806", "5848", "6219", "6316", "6437",
                    "7568", "7900", "13627", "17192", "23323", "23388", "30788", "31137", "16",
                ],
            },
        ],
        enableRankingPage: true,
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const p = page || 1;
            const theme = param != null && String(param) !== "" ? String(param) : "0";
            const optVal = (v, fallback) => String(v == null ? "" : v).split("-")[0] || fallback;
            const sortType = optVal(options && options[0], "1");
            const status = optVal(options && options[1], "0");
            const cate = optVal(options && options[2], "0");
            const zone = optVal(options && options[3], "0");
            const qs = `theme=${encodeURIComponent(theme)}&sortType=${encodeURIComponent(sortType)}&status=${encodeURIComponent(status)}&cate=${encodeURIComponent(cate)}&zone=${encodeURIComponent(zone)}&size=20&page=${p}`;
            const json = await this.getJson(`${this.API_URL}/comic/filter/list?${qs}`);
            const pageData = json.data || {};
            const list = pageData.comicList || pageData.list || [];
            const comics = this.parseComicArray(list);
            const total = Number(pageData.totalNum ?? pageData.total ?? 0);
            const maxPage = total > 0 ? Math.max(1, Math.ceil(total / 20)) : (comics.length >= 20 ? p + 1 : p);
            return { comics, maxPage };
        },
        optionList: [
            {
                options: [
                    "1-更新排序",
                    "2-人气排序",
                ],
            },
            {
                options: [
                    "0-全部进度",
                    "2309-连载中",
                    "2310-已完结",
                    "29205-短篇",
                ],
            },
            {
                options: [
                    "0-全部受众",
                    "3262-少年漫画",
                    "3263-少女漫画",
                    "3264-青年漫画",
                    "13626-女青漫画",
                ],
            },
            {
                options: [
                    "0-全部地区",
                    "2304-日本",
                    "2305-韩国",
                    "2306-欧美",
                    "2307-港台",
                    "2308-内地",
                    "8435-其他",
                ],
            },
        ],
        ranking: {
            options: [
                "0_0-日人气榜",
                "1_0-周人气榜",
                "2_0-月人气榜",
                "3_0-总人气榜",
                "1_1-周吐槽榜",
                "1_2-周订阅榜",
            ],
            load: async (option, page) => {
                const p = page || 1;
                const parts = String(option || "0_0").split("-")[0].split("_");
                const byTime = parts[0] || "0";
                const rankType = parts[1] || "0";
                const json = await this.getJson(
                    `${this.API_URL}/comic/rank/list?tag_id=0&by_time=${encodeURIComponent(byTime)}&rank_type=${encodeURIComponent(rankType)}&page=${p}`
                );
                const comics = this.parseComicArray(json.data);
                return {
                    comics,
                    maxPage: comics.length > 0 ? p + 1 : p,
                };
            },
        },
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = page || 1;
            const json = await this.getJson(
                `${this.API_URL}/search/index?source=0&keyword=${encodeURIComponent(kw)}&page=${p}&size=20`
            );
            const pageData = json.data || {};
            const list = pageData.list || pageData.comicList || [];
            const comics = this.parseComicArray(list);
            const total = Number(pageData.total ?? pageData.totalNum ?? 0);
            const size = Number(pageData.size || 20) || 20;
            const maxPage = total > 0 ? Math.max(1, Math.ceil(total / size)) : (comics.length >= size ? p + 1 : p);
            return { comics, maxPage };
        },
        optionList: [],
    };

    comic = {
        loadInfo: async (id) => {
            const mid = this.cleanId(id);
            const json = await this.getJson(
                `${this.API_URL}/comic/detail/${mid}?_v=2.2.5`,
                "pc",
                this.PC_HOST + "/"
            );
            let detail = json?.data?.data || json?.data?.comicInfo;
            if (!detail || typeof detail !== "object") {
                throw new Error("未获取到漫画详情数据");
            }

            let rawGroups = detail.chapters || detail.chapterList || [];
            if ((!Array.isArray(rawGroups) || rawGroups.length === 0 || detail.isHideChapter === 1) && detail.canRead !== false) {
                try {
                    const pcJson = await this.getJson(
                        `${this.PC_HOST}/api/v1/comic2/comic/detail?id=${mid}`,
                        "pc",
                        this.PC_HOST + "/"
                    );
                    const pcDetail = pcJson?.data?.data || pcJson?.data?.comicInfo;
                    const pcGroups = pcDetail?.chapterList || pcDetail?.chapters;
                    if (Array.isArray(pcGroups) && pcGroups.length > 0) {
                        rawGroups = pcGroups;
                    }
                } catch (_) {
                    // 忽略备用接口异常，继续按主数据校验
                }
            }

            if (detail.canRead === false || !Array.isArray(rawGroups) || rawGroups.length === 0) {
                throw new Error("该作品已被原站屏蔽或受权限限制，暂无可用章节");
            }

            const title = String(detail.title || "").trim();
            if (!title) throw new Error("漫画标题缺失");
            const cover = this.fixUrl(detail.cover);
            if (!cover) throw new Error("漫画封面缺失");

            const authors = Array.isArray(detail.authors)
                ? detail.authors.map(a => String(a?.tag_name || a?.name || "").trim()).filter(Boolean)
                : [];
            const genres = Array.isArray(detail.types)
                ? detail.types.map(t => String(t?.tag_name || t?.name || "").trim()).filter(Boolean)
                : [];
            const statusArr = Array.isArray(detail.status)
                ? detail.status.map(s => String(s?.tag_name || s?.name || "").trim()).filter(Boolean)
                : [];

            const tags = {};
            if (authors.length) tags["作者"] = authors;
            if (genres.length) tags["题材"] = genres;
            if (statusArr.length) tags["状态"] = statusArr;

            const validGroups = [];
            for (const g of rawGroups) {
                const list = Array.isArray(g?.data) ? g.data : [];
                if (!list.length) continue;
                const chMap = new Map();
                // 接口默认最新话在前，反转为最早 → 最新阅读顺序
                for (let i = list.length - 1; i >= 0; i--) {
                    const ch = list[i];
                    if (!ch || ch.chapter_id == null) continue;
                    const cid = String(ch.chapter_id);
                    const cTitle = this.formatChapterTitle(ch.chapter_title);
                    if (!chMap.has(cid)) {
                        chMap.set(cid, cTitle);
                    }
                }
                if (chMap.size > 0) {
                    validGroups.push({
                        title: String(g.title || "连载").trim() || "连载",
                        map: chMap,
                    });
                }
            }

            if (validGroups.length === 0) {
                throw new Error("该作品暂无可用章节");
            }

            let chapters;
            if (validGroups.length === 1) {
                chapters = validGroups[0].map;
            } else {
                chapters = new Map();
                validGroups.forEach((g, idx) => {
                    const gKey = chapters.has(g.title) ? `${g.title}(${idx + 1})` : g.title;
                    chapters.set(gKey, g.map);
                });
            }

            const updateTime = this.formatTimestamp(detail.last_updatetime || detail.lastUpdateTime);

            return new ComicDetails({
                title,
                subTitle: authors.join(", "),
                cover,
                description: String(detail.description || "").trim(),
                tags,
                chapters,
                updateTime,
                url: `${this.MOBILE_HOST}/pages/comic/detail?id=${mid}`,
            });
        },

        loadEp: async (comicId, epId) => {
            const mid = this.cleanId(comicId);
            const cid = this.cleanId(epId);
            const json = await this.getJson(
                `${this.API_URL}/comic/chapter/${mid}/${cid}?_v=2.2.5`,
                "h5",
                this.MOBILE_HOST + "/"
            );
            const data = json?.data?.data;
            if (!data || typeof data !== "object") {
                throw new Error("未获取到章节图片数据");
            }
            if (data.canRead === false) {
                throw new Error("该章节已被原站屏蔽或受等级权限限制，无法免登录阅读");
            }
            const rawList = (Array.isArray(data.page_url_hd) && data.page_url_hd.length > 0)
                ? data.page_url_hd
                : (Array.isArray(data.page_url) ? data.page_url : []);
            const images = rawList.map(u => this.fixUrl(u)).filter(u => /^https?:\/\//i.test(u));
            if (images.length === 0) {
                throw new Error("原站章节图片列表为空");
            }
            return { images };
        },

        onImageLoad: (url, comicId, epId) => ({
            url: this.fixUrl(url),
            headers: {
                "User-Agent": this.UA,
                "Referer": this.MOBILE_HOST + "/",
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            },
        }),

        onThumbnailLoad: (url) => ({
            url: this.fixUrl(url),
            headers: {
                "User-Agent": this.UA,
                "Referer": this.MOBILE_HOST + "/",
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            },
        }),
    };
}
