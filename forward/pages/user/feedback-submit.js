var app = getApp();

Page({
  data: {
    storeId: null,
    storeName: '',
    rating: 3,
    content: '',
    images: [],
    video: '',
    submitting: false,
    starRange: [1, 2, 3, 4, 5],
  },

  onLoad: function (options) {
    var storeId = options.store_id;
    var storeName = options.store_name ? decodeURIComponent(options.store_name) : '';
    if (!storeId) { wx.showToast({ title: '参数错误', icon: 'none' }); return; }
    this.setData({ storeId: storeId, storeName: storeName });
  },

  onStarTap: function (e) {
    var val = e.currentTarget.dataset.value;
    if (val != null) this.setData({ rating: parseInt(val, 10) });
  },

  onContentInput: function (e) {
    this.setData({ content: (e.detail && e.detail.value) || '' });
  },

  addImage: function () {
    var that = this;
    wx.chooseMedia({
      count: 9 - (this.data.images || []).length,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: function (res) {
        var files = (res.tempFiles || []).map(function (f) { return f.tempFilePath; });
        var images = (that.data.images || []).concat(files).slice(0, 9);
        that.setData({ images: images });
      },
    });
  },

  removeImage: function (e) {
    var idx = e.currentTarget.dataset.index;
    var arr = (this.data.images || []).slice();
    arr.splice(idx, 1);
    this.setData({ images: arr });
  },

  addVideo: function () {
    var that = this;
    if (this.data.video) { wx.showToast({ title: '最多上传一个视频', icon: 'none' }); return; }
    wx.chooseMedia({
      count: 1,
      mediaType: ['video'],
      sourceType: ['album', 'camera'],
      success: function (res) {
        var path = res.tempFiles && res.tempFiles[0] && res.tempFiles[0].tempFilePath;
        if (path) that.setData({ video: path });
      },
    });
  },

  removeVideo: function () { this.setData({ video: '' }); },

  submit: function () {
    if (this.data.submitting) return;
    var content = (this.data.content || '').trim();
    if (!content) { wx.showToast({ title: '请填写点评内容', icon: 'none' }); return; }
    var userInfo = wx.getStorageSync('userInfo') || {};
    if (!userInfo.id) { wx.showToast({ title: '请先登录', icon: 'none' }); return; }
    var storeId = this.data.storeId;
    if (!storeId) { wx.showToast({ title: '店铺信息异常', icon: 'none' }); return; }

    this.setData({ submitting: true });
    var baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    var that = this;
    var imageUrls = [];
    var videoUrl = '';
    var images = this.data.images || [];
    var video = this.data.video || '';
    var idx = 0;

    function uploadNextImage() {
      if (idx >= images.length) {
        if (video) {
          uploadVideo(function () { doPost(); });
        } else { doPost(); }
        return;
      }
      wx.uploadFile({
        url: baseUrl + '/api/tasks/upload-media',
        filePath: images[idx],
        name: 'file',
        formData: { type: 'image', user_id: userInfo.id },
        success: function (res) {
          try {
            var data = JSON.parse(res.data);
            if (data.code === 200 && data.data && data.data.url) {
              imageUrls.push(data.data.url);
              idx++;
              uploadNextImage();
            } else { that.setData({ submitting: false }); wx.showToast({ title: '图片上传失败', icon: 'none' }); }
          } catch (e) { that.setData({ submitting: false }); wx.showToast({ title: '上传失败', icon: 'none' }); }
        },
        fail: function () { that.setData({ submitting: false }); wx.showToast({ title: '上传失败', icon: 'none' }); },
      });
    }

    function uploadVideo(cb) {
      wx.uploadFile({
        url: baseUrl + '/api/tasks/upload-media',
        filePath: video,
        name: 'file',
        formData: { type: 'video', user_id: userInfo.id },
        success: function (res) {
          try {
            var data = JSON.parse(res.data);
            if (data.code === 200 && data.data && data.data.url) { videoUrl = data.data.url; cb(); }
            else { that.setData({ submitting: false }); wx.showToast({ title: '视频上传失败', icon: 'none' }); }
          } catch (e) { that.setData({ submitting: false }); wx.showToast({ title: '上传失败', icon: 'none' }); }
        },
        fail: function () { that.setData({ submitting: false }); wx.showToast({ title: '上传失败', icon: 'none' }); },
      });
    }

    function doPost() {
      wx.request({
        url: baseUrl + '/api/feedbacks',
        method: 'POST',
        header: { 'content-type': 'application/json' },
        data: {
          store_id: parseInt(storeId, 10),
          user_id: userInfo.id,
          content: content,
          rating: that.data.rating,
          image_urls: imageUrls.length ? imageUrls : undefined,
          video_url: videoUrl || undefined,
        },
        success: function (res) {
          that.setData({ submitting: false });
          if (res.data && res.data.code === 200) {
            wx.showToast({ title: '点评成功', icon: 'success' });
            setTimeout(function () { wx.navigateBack(2); }, 800);
          } else { wx.showToast({ title: (res.data && res.data.message) || '提交失败', icon: 'none' }); }
        },
        fail: function () { that.setData({ submitting: false }); wx.showToast({ title: '网络错误', icon: 'none' }); },
      });
    }

    if (images.length > 0) uploadNextImage();
    else if (video) uploadVideo(doPost);
    else doPost();
  },
});
