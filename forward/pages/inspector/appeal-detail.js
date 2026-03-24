var app = getApp();

Page({
  data: {
    userInfo: null,
    id: null,
    detail: null,
    loading: true,
    content: '',
    images: [],
    video: '',
    submitting: false,
  },

  onLoad: function (opts) {
    var id = opts.id;
    if (!id) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      return;
    }
    var u = wx.getStorageSync('userInfo');
    if (!u || !u.id || u.role_type !== 4) {
      wx.showToast({ title: '请使用第三方质检账号登录', icon: 'none' });
      setTimeout(function () { wx.reLaunch({ url: '/pages/index/index' }); }, 1500);
      return;
    }
    this.setData({ id: id, userInfo: u });
    this.loadDetail();
  },

  loadDetail: function () {
    var that = this;
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.request({
      url: baseUrl + '/api/appeals/' + this.data.id,
      method: 'GET',
      data: { inspector_id: this.data.userInfo.id },
      success: function (res) {
        if (res.data && res.data.code === 200 && res.data.data) {
          that.setData({ detail: res.data.data, loading: false });
        } else {
          that.setData({ loading: false });
          wx.showToast({ title: (res.data && res.data.message) || '加载失败', icon: 'none' });
        }
      },
      fail: function () {
        that.setData({ loading: false });
        wx.showToast({ title: '网络错误', icon: 'none' });
      },
    });
  },

  goTab: function (e) {
    var tab = e.currentTarget.dataset.tab;
    if (tab === 'hq') {
      wx.redirectTo({ url: '/pages/inspector/index' });
    } else if (tab === 'appeal') {
      wx.redirectTo({ url: '/pages/inspector/appeal-list' });
    } else if (tab === 'me') {
      wx.redirectTo({ url: '/pages/inspector/profile' });
    }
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

  submitReview: function () {
    var that = this;
    var content = (this.data.content || '').trim();
    if (!content) {
      wx.showToast({ title: '请填写复查点评', icon: 'none' });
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
        url: baseUrl + '/api/appeals/' + that.data.id + '/handle',
        method: 'POST',
        header: { 'content-type': 'application/json' },
        data: {
          inspector_id: that.data.userInfo.id,
          status: 2,
          verdict: content,
          review_materials: {
            images: imageUrls,
            video: videoUrl || null,
          },
        },
        success: function (res) {
          that.setData({ submitting: false });
          if (res.data && res.data.code === 200) {
            wx.showToast({ title: '提交成功', icon: 'success' });
            setTimeout(function () { wx.navigateBack(); }, 1500);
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

  goTab: function (e) {
    var url = e.currentTarget.dataset.url;
    if (url) wx.redirectTo({ url: url });
  },
});

