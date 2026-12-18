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
        return "需要登录账号：该内容或功能需登录源站账号后才能访问（HTTP 401）" + suffix;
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

class Picacg extends ComicSource {
    name = "Picacg"

    key = "picacg"

    version = "1.0.11"

    tags = ["A级", "18+", "中文"]

    minAppVersion = "1.0.0"

    url = "https://yujunluo.github.io/venera-sources/picacg.js"

    static defaultApiUrl = "https://picaapi.picacomic.com"

    apiKey = "C69BAF41DA5ABD1FFEDC6D2FEA56B";

    createSignature(path, nonce, time, method) {
        let data = path + time + nonce + method + this.apiKey
        let key = '~d}$Q7$eIni=V)9\\RK/P.RM4;9[7|@/CA}b~OW!3?EV`:<>M7pddUBL5n|0/*Cn'
        let s = Convert.encodeUtf8(key)
        let h = Convert.encodeUtf8(data.toLowerCase())
        return Convert.hmacString(s, h, 'sha256')
    }

    buildHeaders(method, path, token) {
        let uuid = createUuid()
        let nonce = uuid.replace(/-/g, '')
        let time = (new Date().getTime() / 1000).toFixed(0)
        let signature = this.createSignature(path, nonce, time, method.toUpperCase())
        return {
            "api-key": "C69BAF41DA5ABD1FFEDC6D2FEA56B",
            "accept": "application/vnd.picacomic.com.v1+json",
            "app-channel": this.loadSetting('appChannel') || "3",
            "authorization": token ?? "",
            "time": time,
            "nonce": nonce,
            "app-version": "2.2.1.3.3.4",
            "app-uuid": "defaultUuid",
            "image-quality": this.loadSetting('imageQuality') || "original",
            "app-platform": "android",
            "app-build-version": "45",
            "Content-Type": "application/json; charset=UTF-8",
            "user-agent": "okhttp/3.8.1",
            "version": "v1.5.4",
            "signature": signature,
            "http_client": "dart:io",
        }
    }

    // 统一请求入口：401 时自动重登并重试一次
    // urlPath 用于拼接 URL；signPath 用于签名，缺省时同 urlPath
    // （部分历史接口签名带前导斜杠，须显式传 signPath 保持签名一致）
    async request(method, urlPath, body, retry = true, signPath = urlPath) {
        let url = `${this.loadSetting('base_url')}/${urlPath}`
        let send = () => method === 'POST'
            ? Network.post(url, this.buildHeaders(method, signPath, this.loadData('token')), body)
            : Network.get(url, this.buildHeaders(method, signPath, this.loadData('token')))
        let res = await send()
        if (retry && res.status === 401) {
            await this.account.reLogin()
            res = await send()
        }
        return res
    }

    // 统一 JSON 请求：检查状态码 + 解析，业务层只管数据
    async json(method, urlPath, body, retry = true, signPath = urlPath) {
        let res = await this.request(method, urlPath, body, retry, signPath)
        if (res.status !== 200) {
            let reason = ''
            try { reason = JSON.parse(res.body).message ?? '' } catch (e) {}
            throw __wbHttpErr(res, reason)
        }
        return JSON.parse(res.body)
    }

    account = {
        reLogin: async () => {
            if (!this.isLogged) {
                throw new Error('需要登录账号：哔咔漫画需登录源站账号后才能浏览与访问');
            }
            let account = this.loadData('account')
            if (!Array.isArray(account)) {
                throw new Error('自动重登失败：本地保存的账号信息无效，请重新登录哔咔账号');
            }
            let username = account[0]
            let password = account[1]
            return await this.account.login(username, password)
        },
        login: async (account, pwd) => {
            let body = JSON.stringify({
                email: account,
                password: pwd
            })
            // 登录接口不携带 token，单独发（不复用带 token 的统一封装）
            let res = await Network.post(
                `${this.loadSetting('base_url')}/auth/sign-in`,
                this.buildHeaders('POST', 'auth/sign-in'),
                body)
            if (res.status === 200) {
                let json = JSON.parse(res.body)
                if (!json.data?.token) {
                    throw '登录失败：源站未返回有效登录令牌，请检查账号密码或切换分流后重试'
                }
                this.saveData('token', json.data.token)
                return 'ok'
            }
            // 把后端错误信息透传给用户(如账号密码错误、IP 被封等)
            let reason = ''
            try {
                let json = JSON.parse(res.body)
                reason = json.message ?? ''
            } catch (e) {}
            throw '登录失败 (HTTP ' + res.status + ')' + (reason ? ': ' + reason : '')
        },

        logout: () => {
            this.deleteData('token')
        },

        registerWebsite: "https://manhuabika.com/pregister/?"
    }

    parseComic(comic) {
        let tags = []
        tags.push(...(comic.tags ?? []))
        tags.push(...(comic.categories ?? []))
        return new Comic({
            id: comic._id,
            title: comic.title,
            subTitle: comic.author,
            cover: comic.thumb.fileServer + '/static/' + comic.thumb.path,
            tags: tags,
            description: `${comic.totalLikes ?? comic.likesCount} likes`,
            maxPage: comic.pagesCount,
        })
    }

    explore = [
        {
            title: "Picacg Random",
            type: "multiPageComicList",
            load: async (page) => {
                if (!this.isLogged) throw '需要登录账号：哔咔漫画需登录源站账号后才能浏览与访问'
                let data = await this.json('GET', 'comics/random')
                return { comics: data.data.comics.map(c => this.parseComic(c)) }
            }
        },
        {
            title: "Picacg Latest",
            type: "multiPageComicList",
            load: async (page) => {
                if (!this.isLogged) throw '需要登录账号：哔咔漫画需登录源站账号后才能浏览与访问'
                let data = await this.json('GET', `comics?page=${page}&s=dd`)
                return { comics: data.data.comics.docs.map(c => this.parseComic(c)) }
            }
        },
        {
            title: "Picacg H24",
            type: "multiPageComicList",
            load: async (page) => {
                if (!this.isLogged) throw '需要登录账号：哔咔漫画需登录源站账号后才能浏览与访问'
                let data = await this.json('GET', 'comics/leaderboard?tt=H24&ct=VC')
                return { comics: data.data.comics.map(c => this.parseComic(c)) }
            }
        },
        {
            title: "Picacg D7",
            type: "multiPageComicList",
            load: async (page) => {
                if (!this.isLogged) throw '需要登录账号：哔咔漫画需登录源站账号后才能浏览与访问'
                let data = await this.json('GET', 'comics/leaderboard?tt=D7&ct=VC')
                return { comics: data.data.comics.map(c => this.parseComic(c)) }
            }
        },
        {
            title: "Picacg D30",
            type: "multiPageComicList",
            load: async (page) => {
                if (!this.isLogged) throw '需要登录账号：哔咔漫画需登录源站账号后才能浏览与访问'
                let data = await this.json('GET', 'comics/leaderboard?tt=D30&ct=VC')
                return { comics: data.data.comics.map(c => this.parseComic(c)) }
            }
        }
    ]

    /// 分类页面
    /// 一个漫画源只能有一个分类页面, 也可以没有, 设置为null禁用分类页面
    category = {
        /// 标题, 同时为标识符, 不能与其他漫画源的分类页面重复
        title: "Picacg",
        parts: [
            {
                name: "主题",
                type: "fixed",
                categories: [
                    "大家都在看",
                    "大濕推薦",
                    "那年今天",
                    "官方都在看",
                    "嗶咔漢化",
                    "全彩",
                    "長篇",
                    "同人",
                    "短篇",
                    "圓神領域",
                    "碧藍幻想",
                    "CG雜圖",
                    "英語 ENG",
                    "生肉",
                    "純愛",
                    "百合花園",
                    "耽美花園",
                    "偽娘哲學",
                    "後宮閃光",
                    "扶他樂園",
                    "單行本",
                    "姐姐系",
                    "妹妹系",
                    "SM",
                    "性轉換",
                    "足の恋",
                    "人妻",
                    "NTR",
                    "強暴",
                    "非人類",
                    "艦隊收藏",
                    "Love Live",
                    "SAO 刀劍神域",
                    "Fate",
                    "東方",
                    "WEBTOON",
                    "禁書目錄",
                    "歐美",
                    "Cosplay",
                    "重口地帶"
                ],
                itemType: "category",
            }
        ],
        enableRankingPage: true,
    }

    /// 分类漫画页面, 即点击分类标签后进入的页面
    categoryComics = {
        load: async (category, param, options, page) => {
            let type = param ?? 'c'
            let data = await this.json('GET', `comics?page=${page}&${type}=${encodeURIComponent(category)}&s=${options[0]}`)
            return {
                comics: data.data.comics.docs.map(c => this.parseComic(c)),
                maxPage: data.data.comics.pages
            }
        },
        // 提供选项
        optionList: [
            {
                options: [
                    "dd-New to old",
                    "da-Old to new",
                    "ld-Most likes",
                    "vd-Most nominated",
                ],
            }
        ],
        ranking: {
            options: [
                "H24-Day",
                "D7-Week",
                "D30-Month",
            ],
            load: async (option, page) => {
                let data = await this.json('GET', `comics/leaderboard?tt=${option}&ct=VC`)
                return {
                    comics: data.data.comics.map(c => this.parseComic(c)),
                    maxPage: 1
                }
            }
        }
    }

    /// 搜索
    search = {
        load: async (keyword, options, page) => {
            let data = await this.json(
                'POST',
                `comics/advanced-search?page=${page}`,
                JSON.stringify({ keyword: keyword, sort: options[0] })
            )
            return {
                comics: data.data.comics.docs.map(c => this.parseComic(c)),
                maxPage: data.data.comics.pages
            }
        },
        optionList: [
            {
                options: [
                    "dd-New to old",
                    "da-Old to new",
                    "ld-Most likes",
                    "vd-Most nominated",
                ],
                label: "Sort"
            }
        ]
    }

    /// 收藏（这里原版对 401 直接报「登录过期」而非自动重登，保持不变）
    favorites = {
        multiFolder: false,
        /// 添加或者删除收藏
        addOrDelFavorite: async (comicId, folderId, isAdding) => {
            await this.json('POST', `comics/${comicId}/favourite`, '{}', false)
            return 'ok'
        },
        /// 加载漫画
        loadComics: async (page, folder) => {
            let sort = this.loadSetting('favoriteSort')
            let data = await this.json('GET', `users/favourite?page=${page}&s=${sort}`, undefined, false)
            return {
                comics: data.data.comics.docs.map(c => this.parseComic(c)),
                maxPage: data.data.comics.pages
            }
        }
    }

    /// 单个漫画相关
    comic = {
        // 加载漫画信息
        loadInfo: async (id) => {
            let infoLoader = async () => {
                let data = await this.json('GET', `comics/${id}`)
                return data.data.comic
            }
            let epsLoader = async () => {
                let eps = new Map();
                let i = 1;
                let j = 1;
                let allEps = [];
                while (true) {
                    let data = await this.json('GET', `comics/${id}/eps?page=${i}`);
                    allEps.push(...data.data.eps.docs);
                    if (data.data.eps.pages === i) break;
                    i++;
                }
                allEps.sort((a, b) => a.order - b.order);
                allEps.forEach(e => {
                    eps.set(j.toString(), e.title);
                    j++;
                });
                return eps;
            }
            let relatedLoader = async () => {
                let data = await this.json('GET', `comics/${id}/recommendation`)
                return data.data.comics.map(c => this.parseComic(c))
            }
            let [info, eps, related] = await Promise.all([infoLoader(), epsLoader(), relatedLoader()])
            let tags = {}
            if(info.author) {
                tags['Author'] = [info.author];
            }
            if(info.chineseTeam) {
                tags['Chinese Team'] = [info.chineseTeam];
            }
            let updateTime = new Date(info.updated_at)
            let formattedDate = updateTime.getFullYear() + '-' + (updateTime.getMonth() + 1) + '-' + updateTime.getDate()
            return new ComicDetails({
                title: info.title,
                cover: info.thumb.fileServer + '/static/' + info.thumb.path,
                description: info.description,
                tags: {
                    ...tags,
                    'Categories': info.categories,
                    'Tags': info.tags,
                },
                chapters: eps,
                isFavorite: info.isFavourite ?? false,
                isLiked: info.isLiked ?? false,
                recommend: related,
                commentCount: info.commentsCount,
                likesCount: info.likesCount,
                uploader: info._creator.name,
                updateTime: formattedDate,
                maxPage: info.pagesCount,
            })
        },
        // 获取章节图片
        loadEp: async (comicId, epId) => {
            let images = []
            let i = 1
            while(true) {
                let data = await this.json('GET', `comics/${comicId}/order/${epId}/pages?page=${i}`)
                data.data.pages.docs.forEach(p => {
                    images.push(p.media.fileServer + '/static/' + p.media.path)
                })
                if(data.data.pages.pages === i) break
                i++
            }
            return { images: images }
        },
        likeComic: async (id, isLike) =>  {
            await this.json('POST', `comics/${id}/like`, {})
            return 'ok'
        },
        onImageLoad: async (url, comicId, epId) => {
            return {
                url: url,
                headers: {
                    "user-agent": "okhttp/3.8.1",
                }
            }
        },
        onThumbnailLoad: (url) => {
            return {
                url: url,
                headers: {
                    "user-agent": "okhttp/3.8.1",
                }
            }
        },
        // 加载评论
        loadComments: async (comicId, subId, page, replyTo) => {
            function parseComment(c) {
                return new Comment({
                    userName: c._user.name,
                    avatar: c._user.avatar ? c._user.avatar.fileServer + '/static/' + c._user.avatar.path : undefined,
                    id: c._id,
                    content: c.content,
                    isLiked: c.isLiked,
                    score: c.likesCount ?? 0,
                    replyCount: c.commentsCount,
                    time: c.created_at,
                })
            }
            let path = replyTo
                ? `comments/${replyTo}/childrens?page=${page}`
                : `comics/${comicId}/comments?page=${page}`
            let data = await this.json('GET', path)
            return {
                comments: data.data.comments.docs.map(parseComment),
                maxPage: data.data.comments.pages
            }
        },
        // 发送评论, 返回任意值表示成功
        // 注意：这两个接口的签名路径历史上带前导斜杠，须显式传 signPath 保持签名一致
        sendComment: async (comicId, subId, content, replyTo) => {
            let body = JSON.stringify({ content: content })
            if (replyTo) {
                await this.json('POST', `comments/${replyTo}`, body, true, `/comments/${replyTo}`)
            } else {
                await this.json('POST', `comics/${comicId}/comments`, body, true, `/comics/${comicId}/comments`)
            }
            return 'ok'
        },
        likeComment: async (comicId, subId, commentId, isLike) => {
            await this.json('POST', `comments/${commentId}/like`, '{}', true, `/comments/${commentId}/like`)
            return 'ok'
        },
        onClickTag: (namespace, tag) => {
            if(namespace === 'Author') {
                return {
                    action: 'category',
                    keyword: tag,
                    param: 'a',
                }
            } else if (namespace === 'Categories') {
                return {
                    action: 'category',
                    keyword: tag,
                    param: 'c',
                }
            } else {
                return {
                    action: 'search',
                    keyword: tag,
                }
            }
        }
    }

    settings = {
        base_url: {
            title: "API地址(地址末尾不要添加斜杠)",
            type: "input",
            validator: null,
            default: Picacg.defaultApiUrl,
        },
        'imageQuality': {
            type: 'select',
            title: 'Image quality',
            options: [
                {
                    value: 'original',
                },
                {
                    value: 'medium'
                },
                {
                    value: 'low'
                }
            ],
            default: 'original',
        },
        'appChannel': {
            type: 'select',
            title: 'App channel',
            options: [
                {
                    value: '1',
                },
                {
                    value: '2'
                },
                {
                    value: '3'
                }
            ],
            default: '3',
        },
        'favoriteSort': {
            type: 'select',
            title: 'Favorite sort',
            options: [
                {
                    value: 'dd',
                    text: 'New to old'
                },
                {
                    value: 'da',
                    text: 'Old to new'
                },
            ],
            default: 'dd',
        }
    }

    translation = {
        'zh_CN': {
            'Picacg Random': "哔咔随机",
            'Picacg Latest': "哔咔最新",
            'Picacg H24': "哔咔日榜",
            'Picacg D7': "哔咔周榜",
            'Picacg D30': "哔咔月榜",
            'New to old': "新到旧",
            'Old to new': "旧到新",
            'Most likes': "最多喜欢",
            'Most nominated': "最多指名",
            'Day': "日",
            'Week': "周",
            'Month': "月",
            'Author': "作者",
            'Chinese Team': "汉化组",
            'Categories': "分类",
            'Tags': "标签",
            'Image quality': "图片质量",
            'App channel': "分流",
            'Favorite sort': "收藏排序",
            'Sort': "排序",
        },
        'zh_TW': {
            'Picacg Random': "哔咔隨機",
            'Picacg Latest': "哔咔最新",
            'Picacg H24': "哔咔日榜",
            'Picacg D7': "哔咔週榜",
            'Picacg D30': "哔咔月榜",
            'New to old': "新到舊",
            'Old to new': "舊到新",
            'Most likes': "最多喜歡",
            'Most nominated': "最多指名",
            'Day': "日",
            'Week': "週",
            'Month': "月",
            'Author': "作者",
            'Chinese Team': "漢化組",
            'Categories': "分類",
            'Tags': "標籤",
            'Image quality': "圖片質量",
            'App channel': "分流",
            'Favorite sort': "收藏排序",
            'Sort': "排序",
        },
    }
}
