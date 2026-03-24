const app = getApp();

Page({
  data: {
    storeList: [],
    storeIndex: 0,
    title: '',
    description: '',
    deadlineDate: '',
    deadlineTime: '',
    rewardAmount: '',
    maxAcceptances: '',
    minRatingRequired: 4,
    loadingStores: true,
    submitting: false,
  },

  onLoad() {
    const userInfo = wx.getStorageSync('userInfo');
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 1500);
      return;
    }
    this.setData({ userInfo });
    this.loadStores();
  },

  loadStores() {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    const userInfo = this.data.userInfo;
    wx.request({
      url: `${baseUrl}/api/stores?headquarters_id=${userInfo.id}`,
      method: 'GET',
      success: (res) => {
        const raw = (res.data && res.data.data) || [];
        this.setData({ storeList: raw, loadingStores: false });
      },
      fail: () => this.setData({ loadingStores: false }),
    });
  },

  onStoreChange(e) {
    this.setData({ storeIndex: (e.detail && e.detail.value) != null ? Number(e.detail.value) : 0 });
  },
  onTitleInput(e) {
    this.setData({ title: (e.detail && e.detail.value) || '' });
  },
  onDescriptionInput(e) {
    this.setData({ description: (e.detail && e.detail.value) || '' });
  },
  onDeadlineDateChange(e) {
    this.setData({ deadlineDate: (e.detail && e.detail.value) || '' });
  },
  onDeadlineTimeChange(e) {
    this.setData({ deadlineTime: (e.detail && e.detail.value) || '' });
  },
  onRewardInput(e) {
    this.setData({ rewardAmount: (e.detail && e.detail.value) || '' });
  },
  onMaxAcceptancesInput(e) {
    this.setData({ maxAcceptances: (e.detail && e.detail.value) || '' });
  },
  onMinRatingChange(e) {
    const idx = (e.detail && e.detail.value) != null ? Number(e.detail.value) : 3;
    this.setData({ minRatingRequired: idx + 1 });
  },

  validate() {
    const { title, storeList, storeIndex, deadlineDate, deadlineTime } = this.data;
    const t = (title || '').trim();
    if (!t) {
      wx.showToast({ title: '请填写任务标题', icon: 'none' });
      return false;
    }
    if (!storeList.length) {
      wx.showToast({ title: '暂无店铺，请先添加店铺', icon: 'none' });
      return false;
    }
    const store = storeList[storeIndex];
    if (!store || store.latitude == null || store.longitude == null) {
      wx.showToast({ title: '请选择店铺（需有经纬度）', icon: 'none' });
      return false;
    }
    let deadline = null;
    if (deadlineDate && deadlineTime) {
      deadline = `${deadlineDate}T${deadlineTime}:00`;
    } else if (deadlineDate) {
      deadline = `${deadlineDate}T23:59:00`;
    }
    if (deadline) {
      const deadlineMs = new Date(deadline).getTime();
      if (deadlineMs <= Date.now()) {
        wx.showToast({ title: '截止时间不能早于当前时间', icon: 'none' });
        return false;
      }
    }
    return true;
  },

  submit() {
    if (!this.validate() || this.data.submitting) return;
    const { userInfo, storeList, storeIndex, title, description, deadlineDate, deadlineTime, rewardAmount, maxAcceptances, minRatingRequired } = this.data;
    const store = storeList[storeIndex];
    let deadline = null;
    if (deadlineDate && deadlineTime) {
      deadline = `${deadlineDate}T${deadlineTime}:00`;
    } else if (deadlineDate) {
      deadline = `${deadlineDate}T23:59:00`;
    }
    const payload = {
      title: title.trim(),
      description: (description || '').trim() || null,
      store_id: store.id,
      headquarters_id: userInfo.id,
      latitude: Number(store.latitude),
      longitude: Number(store.longitude),
      deadline: deadline,
      min_rating_required: minRatingRequired,
      reward_amount: rewardAmount ? parseFloat(rewardAmount) : 0,
      max_acceptances: maxAcceptances ? parseInt(maxAcceptances, 10) : null,
    };
    this.setData({ submitting: true });
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.request({
      url: `${baseUrl}/api/tasks`,
      method: 'POST',
      header: { 'content-type': 'application/json' },
      data: payload,
      success: (res) => {
        this.setData({ submitting: false });
        if (res.data && res.data.code === 200) {
          wx.showToast({ title: '发布成功', icon: 'success' });
          setTimeout(() => wx.navigateBack(), 800);
        } else {
          wx.showToast({ title: (res.data && res.data.message) || '发布失败', icon: 'none' });
        }
      },
      fail: () => {
        this.setData({ submitting: false });
        wx.showToast({ title: '网络错误', icon: 'none' });
      },
    });
  },
});
