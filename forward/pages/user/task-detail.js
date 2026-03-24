const app = getApp();

const TASK_STATUS_LABELS = ['待接单', '进行中', '已完成', '已取消'];

Page({
  data: {
    taskId: null,
    task: null,
    taskAcceptanceId: null,
    store: null,
    statusLabel: '',
    loading: true,
    userInfo: null,
    defaultImage: '/images/bg.png',
    fromType: 'accept', // accept: 从接取任务进入；my: 从我的任务进入
    submissionStatus: null, // 最近一次提交状态（0=待审核等）
    submitLabel: '提交任务',
    latestMySubmission: null,
    latestHqStar: null,
    showEndedSubmission: false,
  },

  onLoad(options) {
    const id = options.id;
    if (!id) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      return;
    }
    const fromType = options.from === 'my' ? 'my' : 'accept';
    const userInfo = wx.getStorageSync('userInfo') || null;
    const taskAcceptanceId = options.task_acceptance_id || null;
    const submissionStatus = options.submission_status !== undefined ? Number(options.submission_status) : null;
    let submitLabel = '提交任务';
    if (fromType === 'my' && submissionStatus === 0) {
      submitLabel = '重新上传';
    }
    this.setData({
      taskId: id,
      userInfo: userInfo || null,
      fromType: fromType,
      taskAcceptanceId: taskAcceptanceId,
      submissionStatus: isNaN(submissionStatus) ? null : submissionStatus,
      submitLabel,
    });
    this.loadTask(id);
  },

  onShow() {
    if (this.data.taskId) this.loadTask(this.data.taskId);
  },

  loadTask(id) {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    const userInfo = this.data.userInfo || wx.getStorageSync('userInfo');
    const url = userInfo && userInfo.id ? `${baseUrl}/api/tasks/${id}?user_id=${userInfo.id}` : `${baseUrl}/api/tasks/${id}`;
    this.setData({ loading: true });
    wx.request({
      url,
      method: 'GET',
      success: (res) => {
        if (res.data && res.data.code === 200 && res.data.data) {
          const task = res.data.data;
          const statusLabel = TASK_STATUS_LABELS[task.status] != null ? TASK_STATUS_LABELS[task.status] : '待接单';
          const deadlineText = task.deadline ? formatDateTime(task.deadline) : '—';
          let taskAcceptanceId = this.data.taskAcceptanceId;
          if (!taskAcceptanceId && task.my_acceptance && task.my_acceptance.id) taskAcceptanceId = task.my_acceptance.id;
          let latestSubmissionStatus = this.data.submissionStatus;
          let latestMySubmission = null;
          let latestHqStar = null;
          if (this.data.fromType === 'my') {
            latestMySubmission = getLatestMySubmission(task, userInfo && userInfo.id, taskAcceptanceId);
            latestSubmissionStatus = latestMySubmission ? toNumberOrNull(latestMySubmission.status) : null;
            latestHqStar = getLatestHqStar(latestMySubmission);
          }
          const submitLabel = this.data.fromType === 'my' && latestSubmissionStatus !== null
            ? '重新上传'
            : '提交任务';
          const showEndedSubmission = this.data.fromType === 'my' && (latestSubmissionStatus === 1 || latestSubmissionStatus === 2);
          this.setData({
            task: { ...task, deadlineText },
            statusLabel,
            taskAcceptanceId: taskAcceptanceId || this.data.taskAcceptanceId,
            submissionStatus: latestSubmissionStatus,
            submitLabel,
            latestMySubmission,
            latestHqStar,
            showEndedSubmission,
          });
          if (task.store_id) {
            this.loadStore(task.store_id);
          } else {
            this.setData({ loading: false });
          }
        } else {
          this.setData({ loading: false });
        }
      },
      fail: () => this.setData({ loading: false }),
    });
  },

  loadStore(storeId) {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.request({
      url: `${baseUrl}/api/stores/${storeId}`,
      method: 'GET',
      success: (res) => {
        if (res.data && res.data.code === 200 && res.data.data) {
          const s = res.data.data;
          const cuisine = Array.isArray(s.cuisine) ? s.cuisine : (s.cuisine ? [String(s.cuisine)] : []);
          const signature = Array.isArray(s.signature_dishes) ? s.signature_dishes : [];
          const cuisineText = cuisine.length ? cuisine.join('、') : '';
          const signatureText = signature.length ? signature.join('、') : '';
          this.setData({
            store: {
              ...s,
              cuisineText,
              signatureText,
            },
            loading: false,
          });
        } else {
          this.setData({ loading: false });
        }
      },
      fail: () => this.setData({ loading: false }),
    });
  },

  openMap() {
    const store = this.data.store;
    const task = this.data.task;
    let lat = null;
    let lng = null;
    let name = '';
    let address = '';
    if (store && store.latitude != null && store.longitude != null) {
      lat = Number(store.latitude);
      lng = Number(store.longitude);
      name = store.name || '';
      address = store.address || '';
    } else if (task && task.latitude != null && task.longitude != null) {
      lat = Number(task.latitude);
      lng = Number(task.longitude);
      name = task.title || '';
      address = task.store_name || '';
    }
    if (lat == null || lng == null) {
      wx.showToast({ title: '暂无位置信息', icon: 'none' });
      return;
    }
    wx.openLocation({
      latitude: lat,
      longitude: lng,
      name: name,
      address: address,
      scale: 16,
    });
  },

  previewImage(e) {
    const idx = e.currentTarget.dataset.index;
    const store = this.data.store || {};
    const urls = Array.isArray(store.image_urls) ? store.image_urls : [];
    if (!urls.length) return;
    wx.previewImage({
      current: urls[idx] || urls[0],
      urls: urls,
    });
  },

  acceptTask() {
    const task = this.data.task;
    const userInfo = this.data.userInfo || wx.getStorageSync('userInfo') || {};
    if (!task || !task.id) {
      wx.showToast({ title: '任务信息异常', icon: 'none' });
      return;
    }
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }
    if (task.status !== 0) {
      wx.showToast({ title: '该任务当前不可接', icon: 'none' });
      return;
    }
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.showLoading({ title: '接取中...' });
    wx.request({
      url: `${baseUrl}/api/tasks/${task.id}/accept`,
      method: 'POST',
      header: { 'content-type': 'application/json' },
      data: { user_id: userInfo.id },
      success: (res) => {
        wx.hideLoading();
        if (res.data && res.data.code === 200) {
          wx.showToast({ title: '接单成功', icon: 'success' });
          this.loadTask(task.id);
        } else {
          wx.showToast({ title: (res.data && res.data.message) || '接单失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '网络错误', icon: 'none' });
      },
    });
  },

  submitTask() {
    const task = this.data.task;
    const taskAcceptanceId = this.data.taskAcceptanceId;
    if (!task || !task.id) {
      wx.showToast({ title: '任务信息异常', icon: 'none' });
      return;
    }
    let url = '/pages/user/task-submit?task_id=' + task.id;
    if (taskAcceptanceId) url += '&task_acceptance_id=' + taskAcceptanceId;
    wx.navigateTo({ url });
  },
});

function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${h}:${min}`;
}

function getLatestMySubmissionStatus(task, userId, taskAcceptanceId) {
  const latest = getLatestMySubmission(task, userId, taskAcceptanceId);
  return latest ? toNumberOrNull(latest.status) : null;
}

function getLatestMySubmission(task, userId, taskAcceptanceId) {
  const submissions = (task && Array.isArray(task.submissions)) ? task.submissions : [];
  if (!submissions.length) return null;
  const matched = submissions.filter((s) => {
    if (taskAcceptanceId && Number(s.task_acceptance_id) === Number(taskAcceptanceId)) return true;
    if (userId && Number(s.user_id) === Number(userId)) return true;
    return false;
  });
  const source = matched.length ? matched : submissions;
  source.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  return source[0] || null;
}

function getLatestHqStar(submission) {
  if (!submission || !Array.isArray(submission.reviews)) return null;
  const hqReviews = submission.reviews.filter((r) => Number(r.type) === 2);
  if (!hqReviews.length) return null;
  hqReviews.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
  const score = toNumberOrNull(hqReviews[0] && hqReviews[0].score);
  if (score == null || score <= 0) return null;
  return score;
}

function toNumberOrNull(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}

