var app = getApp();

Page({
  data: {
    userInfo: null,
    task_submission_id: null,
    store_id: null,
    appeal_reason: '',
    original_score: '',
    images: [],
    video: '',
    submitting: false,
  },

  onLoad: function (opts) {
    var u = wx.getStorageSync('userInfo');
    if (!u || !u.id) {
      wx.showToast({ title: '请先登录', icon: 'none' });
      setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 1500);
      return;
    }
    var task_submission_id = opts.task_submission_id;
    var store_id = opts.store_id;
    if (!task_submission_id || !store_id) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      return;
    }
    this.setData({
      userInfo: u,
      task_submission_id: task_submission_id,
      store_id: store_id,
    });
  },

  onReasonInput: function (e) {
    this.setData({ appeal_reason: (e.detail && e.detail.value) || '' });
  },

  onScoreInput: function (e) {
    this.setData({ original_score: (e.detail && e.detail.value) || '' });
  },

  chooseImage: function () {
    var that = this;
    wx.chooseImage({
      count: 6,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: function (res) {
        that.setData({ images: res.tempFilePaths || [] });
      },
    });
  },

  chooseVideo: function () {
    var that = this;
    wx.chooseVideo({
      sourceType: ['album', 'camera'],
      maxDuration: 30,
      success: function (res) {
        if (res.tempFilePath) {
          that.setData({ video: res.tempFilePath });
        }
      },
    });
  },

  submit: function () {
    var that = this;
    var reason = (this.data.appeal_reason || '').trim();
    if (!reason) {
      wx.showToast({ title: '请填写申诉理由', icon: 'none' });
      return;
    }
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var images = this.data.images || [];
    var video = this.data.video || '';
    var score = this.data.original_score.trim();

    var payload = {
      task_submission_id: parseInt(this.data.task_submission_id, 10),
      store_id: parseInt(this.data.store_id, 10),
      appealer_id: this.data.userInfo.id,
      appeal_reason: reason,
    };
    if (score) {
      var n = parseFloat(score);
      if (!isNaN(n)) payload.original_score = n;
    }

    this.setData({ submitting: true });
    var imageUrls = [];
    var videoUrl = '';
    var idx = 0;

    function doPost() {
      if (imageUrls.length || videoUrl) {
        payload.appeal_evidence = {
          images: imageUrls,
          video: videoUrl || null,
        };
      }
      wx.request({
        url: baseUrl + '/api/appeals',
        method: 'POST',
        header: { 'content-type': 'application/json' },
        data: payload,
        success: function (res) {
          that.setData({ submitting: false });
          if (res.data && res.data.code === 200) {
            wx.showToast({ title: '申诉已提交', icon: 'success' });
            setTimeout(function () {
              wx.navigateBack();
            }, 1500);
          } else {
            wx.showToast({ title: (res.data && res.data.message) || '提交失败', icon: 'none' });
          }
        },
        fail: function () {
          that.setData({ submitting: false });
          wx.showToast({ title: '网络错误', icon: 'none' });
        },
      });
    }

    function uploadNextImage() {
      if (idx >= images.length) {
        if (video) {
          uploadVideo(function () { doPost(); });
        } else {
          doPost();
        }
        return;
      }
      wx.uploadFile({
        url: baseUrl + '/api/tasks/upload-media',
        filePath: images[idx],
        name: 'file',
        formData: { type: 'image', user_id: that.data.userInfo.id },
        success: function (res) {
          try {
            var data = JSON.parse(res.data);
            if (data.code === 200 && data.data && data.data.url) {
              imageUrls.push(data.data.url);
              idx++;
              uploadNextImage();
            } else {
              that.setData({ submitting: false });
              wx.showToast({ title: '图片上传失败', icon: 'none' });
            }
          } catch (e) {
            that.setData({ submitting: false });
            wx.showToast({ title: '上传失败', icon: 'none' });
          }
        },
        fail: function () {
          that.setData({ submitting: false });
          wx.showToast({ title: '上传失败', icon: 'none' });
        },
      });
    }

    function uploadVideo(cb) {
      wx.uploadFile({
        url: baseUrl + '/api/tasks/upload-media',
        filePath: video,
        name: 'file',
        formData: { type: 'video', user_id: that.data.userInfo.id },
        success: function (res) {
          try {
            var data = JSON.parse(res.data);
            if (data.code === 200 && data.data && data.data.url) {
              videoUrl = data.data.url;
              cb();
            } else {
              that.setData({ submitting: false });
              wx.showToast({ title: '视频上传失败', icon: 'none' });
            }
          } catch (e) {
            that.setData({ submitting: false });
            wx.showToast({ title: '上传失败', icon: 'none' });
          }
        },
        fail: function () {
          that.setData({ submitting: false });
          wx.showToast({ title: '上传失败', icon: 'none' });
        },
      });
    }

    if (images.length > 0) {
      uploadNextImage();
    } else if (video) {
      uploadVideo(doPost);
    } else {
      doPost();
    }
  },
});
