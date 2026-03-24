const app = getApp();

Page({
  data: {
    taskId: null,
    task: null,
    taskAcceptanceId: null,
    // 问卷评分结构：按维度 + 小项，默认3星=一般/没感觉
    ratingGroups: [
      {
        key: 'dish',
        title: '菜品情况',
        items: [
          { key: 'score', label: '整体菜品' },
          { key: 'variety', label: '菜品丰富度' },
          { key: 'presentation', label: '摆盘观感' },
          { key: 'portion', label: '份量合理性' },
          { key: 'taste', label: '口味/温度' },
          { key: 'speed', label: '出餐速度' },
        ],
      },
      {
        key: 'service',
        title: '服务情况',
        items: [
          { key: 'score', label: '整体服务' },
          { key: 'response', label: '响应速度' },
          { key: 'initiative', label: '主动服务' },
          { key: 'attitude', label: '态度礼貌' },
          { key: 'professionalism', label: '专业度' },
        ],
      },
      {
        key: 'hygiene',
        title: '卫生情况',
        items: [
          { key: 'score', label: '整体卫生' },
          { key: 'table', label: '桌面清洁' },
          { key: 'floor', label: '地面整洁' },
          { key: 'tableware', label: '餐具洁净' },
          { key: 'kitchen', label: '后厨/明档' },
          { key: 'restroom', label: '洗手间' },
        ],
      },
      {
        key: 'environment',
        title: '环境氛围',
        items: [
          { key: 'score', label: '整体环境' },
          { key: 'queue', label: '排队/等位体验' },
          { key: 'decor', label: '装修与氛围' },
          { key: 'noise', label: '噪音/拥挤程度' },
          { key: 'comfort', label: '整体舒适度' },
        ],
      },
      {
        key: 'value',
        title: '性价比',
        items: [
          { key: 'score', label: '整体性价比' },
          { key: 'price', label: '价格合理性' },
          { key: 'portion_value', label: '份量与价格匹配' },
          { key: 'discount', label: '优惠/活动满意度' },
        ],
      },
      {
        key: 'safety',
        title: '安全/合规',
        items: [
          { key: 'score', label: '整体安全感受' },
          { key: 'food_safety', label: '食品安全感受' },
          { key: 'compliance', label: '人员/证照/操作规范' },
        ],
      },
    ],
    starRange: [1, 2, 3, 4, 5],
    ratings: {
      dish: { score: 3, variety: 3, presentation: 3, portion: 3, taste: 3, speed: 3 },
      service: { score: 3, response: 3, initiative: 3, attitude: 3, professionalism: 3 },
      hygiene: { score: 3, table: 3, floor: 3, tableware: 3, kitchen: 3, restroom: 3 },
      environment: { score: 3, queue: 3, decor: 3, noise: 3, comfort: 3 },
      value: { score: 3, price: 3, portion_value: 3, discount: 3 },
      safety: { score: 3, food_safety: 3, compliance: 3 },
    },
    innerComment: '',
    images: [],
    videos: [],
    submitting: false,
  },

  onLoad(options) {
    const id = options.task_id;
    const accId = options.task_acceptance_id || null;
    if (!id) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 1500);
      return;
    }
    this.setData({ taskId: id, taskAcceptanceId: accId || null });
    this.loadTask(id);
  },

  loadTask(id) {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    const userInfo = wx.getStorageSync('userInfo') || {};
    const userId = userInfo.id;
    const url = userId ? `${baseUrl}/api/tasks/${id}?user_id=${userId}` : `${baseUrl}/api/tasks/${id}`;
    wx.request({
      url,
      method: 'GET',
      success: (res) => {
        if (res.data && res.data.code === 200 && res.data.data) {
          const data = res.data.data;
          this.setData({ task: data });
          if (!this.data.taskAcceptanceId && data.my_acceptance && data.my_acceptance.id) {
            this.setData({ taskAcceptanceId: data.my_acceptance.id });
          }
        }
      },
    });
  },

  onInnerCommentInput(e) {
    this.setData({ innerComment: (e.detail && e.detail.value) || '' });
  },

  onStarTap(e) {
    const groupKey = e.currentTarget.dataset.group;
    const fieldKey = e.currentTarget.dataset.field;
    const value = Number(e.currentTarget.dataset.value || 0);
    if (!groupKey || !fieldKey || !value) return;
    const ratings = { ...this.data.ratings };
    const group = { ...(ratings[groupKey] || {}) };
    group[fieldKey] = value;
    ratings[groupKey] = group;
    this.setData({ ratings });
  },

  addImage() {
    const that = this;
    wx.chooseMedia({
      count: 9,
      mediaType: ['image'],
      success(res) {
        const files = res.tempFiles || [];
        const paths = files.map((f) => f.tempFilePath);
        that.setData({ images: that.data.images.concat(paths) });
      },
    });
  },

  removeImage(e) {
    const idx = e.currentTarget.dataset.index;
    const arr = this.data.images.slice();
    arr.splice(idx, 1);
    this.setData({ images: arr });
  },

  previewImage(e) {
    const idx = e.currentTarget.dataset.index;
    const urls = this.data.images || [];
    if (!urls.length) return;
    wx.previewImage({
      current: urls[idx] || urls[0],
      urls,
    });
  },

  addVideo() {
    const that = this;
    wx.chooseMedia({
      count: 3,
      mediaType: ['video'],
      success(res) {
        const files = res.tempFiles || [];
        const paths = files.map((f) => f.tempFilePath);
        that.setData({ videos: that.data.videos.concat(paths) });
      },
    });
  },

  removeVideo(e) {
    const idx = e.currentTarget.dataset.index;
    const arr = this.data.videos.slice();
    arr.splice(idx, 1);
    this.setData({ videos: arr });
  },

  submit() {
    if (this.data.submitting) return;
    const hasImg = (this.data.images || []).length > 0;
    const hasVideo = (this.data.videos || []).length > 0;
    if (!hasImg && !hasVideo) {
      wx.showToast({ title: '请至少上传照片或视频中的一类', icon: 'none' });
      return;
    }
    const taskAcceptanceId = this.data.taskAcceptanceId;
    if (!taskAcceptanceId) {
      wx.showToast({ title: '缺少接单信息，请从「我的任务」进入提交', icon: 'none' });
      return;
    }
    const userInfo = wx.getStorageSync('userInfo') || {};
    if (!userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }

    this.setData({ submitting: true });
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    const taskId = this.data.taskId;

    const uploadOne = (filePath, type) => {
      return new Promise((resolve, reject) => {
        wx.uploadFile({
          url: baseUrl + '/api/tasks/upload-media',
          filePath,
          name: 'file',
          formData: { type, user_id: userInfo.id },
          success: (res) => {
            try {
              const data = JSON.parse(res.data);
              if (data.code === 200 && data.data && data.data.url) resolve(data.data.url);
              else reject(new Error(data.message || '上传失败'));
            } catch (e) {
              reject(e);
            }
          },
          fail: () => reject(new Error('上传失败')),
        });
      });
    };

    const uploadAll = async () => {
      const imageUrls = [];
      const videoUrls = [];
      const images = this.data.images || [];
      const videos = this.data.videos || [];
      for (let i = 0; i < images.length; i++) {
        try {
          const url = await uploadOne(images[i], 'image');
          imageUrls.push(url);
        } catch (e) {
          wx.showToast({ title: '图片上传失败', icon: 'none' });
          this.setData({ submitting: false });
          return null;
        }
      }
      for (let i = 0; i < videos.length; i++) {
        try {
          const url = await uploadOne(videos[i], 'video');
          videoUrls.push(url);
        } catch (e) {
          wx.showToast({ title: '视频上传失败', icon: 'none' });
          this.setData({ submitting: false });
          return null;
        }
      }
      return { imageUrls, videoUrls };
    };

    const run = () => {
      uploadAll().then((urls) => {
        if (!urls) return;
        const ratings = this.data.ratings || {};
        let sum = 0;
        let count = 0;
        Object.keys(ratings).forEach((dim) => {
          const s = ratings[dim].score;
          if (s != null) {
            sum += Number(s);
            count++;
          }
        });
        const rating_overall = count > 0 ? Math.round((sum / count) * 100) / 100 : null;

        wx.request({
          url: `${baseUrl}/api/tasks/${taskId}/submit`,
          method: 'POST',
          header: { 'content-type': 'application/json' },
          data: {
            user_id: userInfo.id,
            task_acceptance_id: taskAcceptanceId,
            image_urls: urls.imageUrls,
            video_urls: urls.videoUrls,
            user_comment: (this.data.innerComment || '').trim() || undefined,
            rating_detail: ratings,
            rating_overall,
          },
          success: (res) => {
            this.setData({ submitting: false });
            if (res.data && res.data.code === 200) {
              wx.showToast({ title: '提交成功', icon: 'success' });
              setTimeout(() => wx.navigateBack(), 800);
            } else {
              wx.showToast({ title: (res.data && res.data.message) || '提交失败', icon: 'none' });
            }
          },
          fail: () => {
            this.setData({ submitting: false });
            wx.showToast({ title: '网络错误', icon: 'none' });
          },
        });
      });
    };

    run();
  },
});

