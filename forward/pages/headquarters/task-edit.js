const app = getApp();

Page({
  data: {
    taskId: null,
    storeName: '',
    title: '',
    description: '',
    deadlineDate: '',
    deadlineTime: '',
    rewardAmount: '',
    maxAcceptances: '',
    minRatingRequired: 4,
    acceptingStopped: false,
    loading: true,
    submitting: false,
  },

  onLoad(options) {
    const id = options.id;
    if (!id) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      return;
    }
    this.setData({ taskId: id });
    this.loadTask(id);
  },

  loadTask(id) {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.request({
      url: `${baseUrl}/api/tasks/${id}`,
      method: 'GET',
      success: (res) => {
        if (res.data && res.data.code === 200 && res.data.data) {
          const t = res.data.data;
          let deadlineDate = '';
          let deadlineTime = '';
          if (t.deadline) {
            const d = new Date(t.deadline);
            deadlineDate = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            deadlineTime = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
          }
          this.setData({
            storeName: t.store_name || '—',
            title: t.title || '',
            description: t.description || '',
            deadlineDate,
            deadlineTime,
            rewardAmount: t.reward_amount != null ? String(t.reward_amount) : '',
            maxAcceptances: t.max_acceptances != null ? String(t.max_acceptances) : '',
            minRatingRequired: t.min_rating_required != null ? t.min_rating_required : 4,
            acceptingStopped: !!(t.accepting_stopped),
            loading: false,
          });
        } else {
          this.setData({ loading: false });
        }
      },
      fail: () => this.setData({ loading: false }),
    });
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
  onAcceptingStoppedSwitch(e) {
    this.setData({ acceptingStopped: e.detail.value });
  },
  onMinRatingChange(e) {
    const idx = (e.detail && e.detail.value) != null ? Number(e.detail.value) : 3;
    this.setData({ minRatingRequired: idx + 1 });
  },

  submit() {
    const t = (this.data.title || '').trim();
    if (!t) {
      wx.showToast({ title: '请填写任务标题', icon: 'none' });
      return;
    }
    if (this.data.submitting) return;
    const { deadlineDate, deadlineTime, rewardAmount, maxAcceptances, minRatingRequired, acceptingStopped } = this.data;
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
        return;
      }
    }
    const payload = {
      title: t,
      description: (this.data.description || '').trim() || null,
      deadline,
      min_rating_required: minRatingRequired,
      reward_amount: rewardAmount ? parseFloat(rewardAmount) : 0,
      max_acceptances: maxAcceptances ? parseInt(maxAcceptances, 10) : null,
      accepting_stopped: acceptingStopped,
    };
    this.setData({ submitting: true });
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.request({
      url: `${baseUrl}/api/tasks/${this.data.taskId}`,
      method: 'PUT',
      header: { 'content-type': 'application/json' },
      data: payload,
      success: (res) => {
        this.setData({ submitting: false });
        if (res.data && res.data.code === 200) {
          wx.showToast({ title: '保存成功', icon: 'success' });
          setTimeout(() => wx.navigateBack(), 800);
        } else {
          wx.showToast({ title: (res.data && res.data.message) || '保存失败', icon: 'none' });
        }
      },
      fail: () => {
        this.setData({ submitting: false });
        wx.showToast({ title: '网络错误', icon: 'none' });
      },
    });
  },
});
