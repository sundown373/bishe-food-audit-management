var app = getApp();

Page({
  data: {
    userInfo: null,
    task_submission_id: null,
    task_id: null,
    content: '',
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
    if (!task_submission_id) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      return;
    }
    this.setData({
      userInfo: u,
      task_submission_id: task_submission_id,
      task_id: opts.task_id || null,
    });
  },

  onContentInput: function (e) {
    this.setData({ content: (e.detail && e.detail.value) || '' });
  },

  chooseImage: function () {
    var that = this;
    wx.chooseImage({
      count: 6,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: function (res) {
        var paths = res.tempFilePaths || [];
        that.setData({ images: paths });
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
    var content = (this.data.content || '').trim();
    if (!content) {
      wx.showToast({ title: '请填写整改说明', icon: 'none' });
      return;
    }
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var images = this.data.images || [];
    var video = this.data.video || '';
    this.setData({ submitting: true });

    var imageUrls = [];
    var videoUrl = '';
    var idx = 0;

    function doPost() {
      wx.request({
        url: baseUrl + '/api/feedbacks/reviews',
        method: 'POST',
        header: { 'content-type': 'application/json' },
        data: {
          task_submission_id: parseInt(that.data.task_submission_id, 10),
          type: 3,
          reviewer_id: that.data.userInfo.id,
          content: content,
          after_photo_urls: imageUrls.length ? imageUrls : undefined,
          review_status: 0,
        },
        success: function (res) {
          that.setData({ submitting: false });
          if (res.data && res.data.code === 200) {
            wx.showToast({ title: '提交成功', icon: 'success' });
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
