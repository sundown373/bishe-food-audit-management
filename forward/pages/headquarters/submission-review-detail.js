const app = getApp();
const DIM_LABELS = {
  dish: '菜品',
  service: '服务',
  hygiene: '卫生',
  environment: '环境',
  value: '性价比',
  safety: '安全',
};

Page({
  data: {
    taskId: null,
    submissionId: null,
    task: null,
    submission: null,
    loading: true,
    userRatingRows: [],
    aiDimensions: [],
    messageToStore: '',
    storeRectificationType: 'none',
    userStar: null,
    hasHqReview: false,
    canReview: true,
    submitting: false,
  },

  onLoad(options) {
    const taskId = options.taskId;
    const id = options.id;
    if (!taskId || !id) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      return;
    }
    this.setData({ taskId, submissionId: id });
    this.loadDetail(taskId, id);
  },

  loadDetail(taskId, submissionId) {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.request({
      url: baseUrl + '/api/tasks/' + taskId + '/submissions/' + submissionId,
      method: 'GET',
      success: (res) => {
        if (res.data && res.data.code === 200 && res.data.data) {
          const data = res.data.data;
          const task = data.task;
          const submission = data.submission;
          const deadlineText = task.deadline ? formatDateTime(task.deadline) : '—';
          const userRatingRows = buildUserRatingRows(submission.rating_detail);
          const aiDimensions = buildAiDimensions(submission.ai_analysis_detail);
          const reviews = submission.reviews || [];
          const hqReviews = reviews.filter((r) => r.type === 2);
          this.setData({
            task: { ...task, deadlineText },
            submission,
            userRatingRows,
            aiDimensions,
            hasHqReview: hqReviews.length > 0,
            canReview: task.status !== 2,
            loading: false,
          });
        } else {
          this.setData({ loading: false });
        }
      },
      fail: () => this.setData({ loading: false }),
    });
  },

  onMessageInput(e) {
    this.setData({ messageToStore: e.detail.value || '' });
  },

  onRectifyTap(e) {
    const type = e.currentTarget.dataset.type;
    this.setData({ storeRectificationType: type });
  },

  onStarTap(e) {
    const n = e.currentTarget.dataset.n;
    this.setData({ userStar: this.data.userStar === n ? null : n });
  },

  submit() {
    const userInfo = wx.getStorageSync('userInfo') || {};
    if (!userInfo || !userInfo.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      return;
    }
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    const payload = {
      task_submission_id: parseInt(this.data.submissionId, 10),
      type: 2,
      reviewer_id: userInfo.id,
      content: (this.data.messageToStore || '').trim() || undefined,
      store_rectification_type: this.data.storeRectificationType || 'none',
    };
    if (this.data.userStar != null && this.data.userStar >= 1 && this.data.userStar <= 5) {
      payload.score = this.data.userStar;
    }
    this.setData({ submitting: true });
    wx.request({
      url: baseUrl + '/api/feedbacks/reviews',
      method: 'POST',
      header: { 'content-type': 'application/json' },
      data: payload,
      success: (res) => {
        this.setData({ submitting: false });
        if (res.data && res.data.code === 200) {
          wx.showToast({ title: '审核已提交', icon: 'success' });
          setTimeout(function() { wx.navigateBack(); }, 800);
        } else {
          wx.showToast({ title: (res.data && res.data.message) || '提交失败', icon: 'none' });
        }
      },
      fail: () => this.setData({ submitting: false }),
    });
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
  return y + '-' + m + '-' + day + ' ' + h + ':' + min;
}

function buildUserRatingRows(ratingDetail) {
  if (!ratingDetail || typeof ratingDetail !== 'object') return [];
  const rows = [];
  for (const key of Object.keys(ratingDetail)) {
    const dim = ratingDetail[key];
    if (dim && typeof dim === 'object' && dim.score != null) {
      rows.push({ key, label: DIM_LABELS[key] || key, score: dim.score });
    }
  }
  return rows;
}

function buildAiDimensions(aiDetail) {
  if (!aiDetail || typeof aiDetail !== 'object') return [];
  const structured = aiDetail.material_2_structured || aiDetail;
  const dims = structured.dimensions;
  if (!dims || typeof dims !== 'object') return [];
  const list = [];
  for (const key of Object.keys(dims)) {
    const d = dims[key];
    if (d && typeof d === 'object' && d.score != null) {
      list.push({
        key,
        label: DIM_LABELS[key] || key,
        score: d.score,
        comment: d.comment || '',
      });
    }
  }
  return list;
}
