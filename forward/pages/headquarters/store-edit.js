const app = getApp();

const WEEKDAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

// 店铺菜系/口味预设标签（与用户偏好尽量保持一致）
const STORE_CUISINE_TYPE_OPTIONS = [
  '川菜', '粤菜', '湘菜', '赣菜', '鲁菜', '浙菜', '闽菜', '苏菜', '徽菜',
  '东北菜', '西北菜', '火锅', '烧烤', '小吃快餐', '甜品饮品', '日料', '韩餐', '东南亚菜',
  '其他',
];

const STORE_FLAVOR_OPTIONS = [
  '清淡', '微辣', '中辣', '重辣', '偏甜', '偏咸', '麻辣', '酸辣',
  '其他',
];

// 状态：0=未开业/关闭 1=营业 2=停业整改 3=营业整改
const STATUS_LIST = [
  { value: 0, label: '未开业/关闭' },
  { value: 1, label: '营业' },
  { value: 2, label: '停业整改' },
  { value: 3, label: '营业整改' },
];

function parseBusinessHours(str) {
  if (!str || typeof str !== 'string') return { weekdays: WEEKDAY_LABELS.map((label, i) => ({ key: i, label, selected: false })), openTime: '', closeTime: '' };
  const weekdays = WEEKDAY_LABELS.map((label, index) => ({ key: index, label, selected: false }));
  const timeMatch = str.match(/(\d{1,2}:\d{2})-(\d{1,2}:\d{2})/);
  const openTime = timeMatch ? timeMatch[1] : '';
  const closeTime = timeMatch ? timeMatch[2] : '';
  if (str.indexOf('周一至周日') !== -1) {
    weekdays.forEach((w) => (w.selected = true));
  } else {
    WEEKDAY_LABELS.forEach((label, i) => {
      if (str.indexOf(label) !== -1) weekdays[i].selected = true;
    });
  }
  return { weekdays, openTime, closeTime };
}

Page({
  data: {
    storeId: null,
    store: null,
    name: '',
    address: '',
    detail_address: '',
    phone: '',
    description: '',
    latitude: null,
    longitude: null,
    hasLocation: false,
    status: 0,
    statusIndex: 0,
    statusList: STATUS_LIST,
    imageUrls: [],
    defaultImage: '/images/bg.png',
    loading: true,
    isManagerEdit: false,
    weekdays: WEEKDAY_LABELS.map((label, i) => ({ key: i, label, selected: false })),
    openTime: '',
    closeTime: '',
    // 菜系/口味：预设标签多选
    cuisineTypeOptions: STORE_CUISINE_TYPE_OPTIONS.map(function (v) {
      return { value: v, label: v, selected: false };
    }),
    flavorOptions: STORE_FLAVOR_OPTIONS.map(function (v) {
      return { value: v, label: v, selected: false };
    }),
    cuisineList: [],
    signatureDishes: [],
    dishInput: '',
    showCuisineTypePanel: true,
    showFlavorPanel: true,
  },

  onLoad(options) {
    const id = options.id;
    if (!id) {
      wx.showToast({ title: '参数错误', icon: 'none' });
      return;
    }
    this.setData({ storeId: id });
    this.loadStore(id);
  },

  loadStore(id) {
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    wx.request({
      url: `${baseUrl}/api/stores/${id}`,
      method: 'GET',
      success: (res) => {
        if (res.data && res.data.code === 200 && res.data.data) {
          const s = res.data.data;
          const statusList = STATUS_LIST;
          let statusIndex = statusList.findIndex((x) => x.value === (s.status != null ? Number(s.status) : 0));
          if (statusIndex < 0) statusIndex = 0;
          const userInfo = wx.getStorageSync('userInfo') || {};
          const isManagerEdit = userInfo.role_type === 3 && s.manager_id != null && Number(s.manager_id) === Number(userInfo.id);
          const { weekdays, openTime, closeTime } = parseBusinessHours(s.business_hours);
          const cuisineList = Array.isArray(s.cuisine) ? s.cuisine : (s.cuisine ? [String(s.cuisine)] : []);
          const cuisineTypeOptions = STORE_CUISINE_TYPE_OPTIONS.map(function (v) {
            return { value: v, label: v, selected: cuisineList.indexOf(v) !== -1 };
          });
          const flavorOptions = STORE_FLAVOR_OPTIONS.map(function (v) {
            return { value: v, label: v, selected: cuisineList.indexOf(v) !== -1 };
          });
          const signatureDishes = Array.isArray(s.signature_dishes) ? s.signature_dishes : [];
          this.setData({
            store: s,
            name: s.name || '',
            address: s.address || '',
            detail_address: s.detail_address || '',
            phone: s.phone || '',
            description: s.description || '',
            latitude: s.latitude != null ? Number(s.latitude) : null,
            longitude: s.longitude != null ? Number(s.longitude) : null,
            hasLocation: s.latitude != null && s.longitude != null,
            status: s.status != null ? Number(s.status) : 0,
            statusIndex,
            imageUrls: Array.isArray(s.image_urls) ? s.image_urls : [],
            loading: false,
            isManagerEdit: isManagerEdit,
            weekdays,
            openTime,
            closeTime,
            cuisineList,
            cuisineTypeOptions,
            flavorOptions,
            signatureDishes,
          });
        } else {
          this.setData({ loading: false });
          wx.showToast({ title: '加载失败', icon: 'none' });
        }
      },
      fail: () => {
        this.setData({ loading: false });
        wx.showToast({ title: '网络错误', icon: 'none' });
      },
    });
  },

  onNameInput(e) {
    this.setData({ name: (e.detail && e.detail.value) || '' });
  },
  onAddressInput(e) {
    this.setData({ address: (e.detail && e.detail.value) || '' });
  },
  onDetailAddressInput(e) {
    this.setData({ detail_address: (e.detail && e.detail.value) || '' });
  },
  onPhoneInput(e) {
    this.setData({ phone: (e.detail && e.detail.value) || '' });
  },
  onDescriptionInput(e) {
    this.setData({ description: (e.detail && e.detail.value) || '' });
  },

  onWeekdayTap(e) {
    const index = e.currentTarget.dataset.index;
    const weekdays = this.data.weekdays.slice();
    weekdays[index].selected = !weekdays[index].selected;
    this.setData({ weekdays });
  },
  onOpenTimeChange(e) {
    this.setData({ openTime: (e.detail && e.detail.value) || '' });
  },
  onCloseTimeChange(e) {
    this.setData({ closeTime: (e.detail && e.detail.value) || '' });
  },
  buildBusinessHours() {
    const { weekdays, openTime, closeTime } = this.data;
    const selected = weekdays.filter((w) => w.selected);
    if (selected.length === 0 || !openTime || !closeTime) return null;
    const text = openTime + '-' + closeTime;
    if (selected.length === 7) return '周一至周日 ' + text;
    return selected.map((w) => w.label).join('、') + ' ' + text;
  },
  toggleCuisineTypePanel() {
    this.setData({ showCuisineTypePanel: !this.data.showCuisineTypePanel });
  },
  toggleFlavorPanel() {
    this.setData({ showFlavorPanel: !this.data.showFlavorPanel });
  },
  // 预设菜系标签点击
  onCuisineTypeTagTap(e) {
    const value = e.currentTarget.dataset.value;
    const options = (this.data.cuisineTypeOptions || []).map((o) => {
      if (o.value === value) {
        return { value: o.value, label: o.label, selected: !o.selected };
      }
      return o;
    });
    const selectedTypes = options.filter((o) => o.selected).map((o) => o.value);
    const selectedFlavors = (this.data.flavorOptions || []).filter((o) => o.selected).map((o) => o.value);
    this.setData({ cuisineTypeOptions: options, cuisineList: selectedTypes.concat(selectedFlavors) });
  },
  // 预设口味标签点击
  onFlavorTagTap(e) {
    const value = e.currentTarget.dataset.value;
    const options = (this.data.flavorOptions || []).map((o) => {
      if (o.value === value) {
        return { value: o.value, label: o.label, selected: !o.selected };
      }
      return o;
    });
    const selectedFlavors = options.filter((o) => o.selected).map((o) => o.value);
    const selectedTypes = (this.data.cuisineTypeOptions || []).filter((o) => o.selected).map((o) => o.value);
    this.setData({ flavorOptions: options, cuisineList: selectedTypes.concat(selectedFlavors) });
  },
  onDishInput(e) {
    this.setData({ dishInput: (e.detail && e.detail.value) || '' });
  },
  confirmDish() {
    const raw = (this.data.dishInput || '').trim();
    if (!raw) return;
    const signatureDishes = this.data.signatureDishes.concat([raw]);
    this.setData({ signatureDishes, dishInput: '' });
  },
  removeDish(e) {
    const index = e.currentTarget.dataset.index;
    if (index == null) return;
    const signatureDishes = this.data.signatureDishes.slice();
    signatureDishes.splice(index, 1);
    this.setData({ signatureDishes });
  },

  chooseLocation() {
    wx.chooseLocation({
      success: (res) => {
        this.setData({
          address: res.address || '',
          detail_address: res.address || '',
          latitude: res.latitude,
          longitude: res.longitude,
          hasLocation: true,
        });
      },
      fail: (err) => {
        if (err.errMsg && err.errMsg.indexOf('cancel') === -1) {
          wx.showToast({ title: '选择位置失败', icon: 'none' });
        }
      },
    });
  },

  onStatusChange(e) {
    const idx = (e.detail && e.detail.value) != null ? Number(e.detail.value) : 0;
    const statusList = this.data.statusList;
    const item = statusList[idx];
    if (item) this.setData({ statusIndex: idx, status: item.value });
  },

  removeImage(e) {
    const idx = e.currentTarget.dataset.index;
    const imageUrls = this.data.imageUrls.slice();
    imageUrls.splice(idx, 1);
    this.setData({ imageUrls });
  },

  submit() {
    const { storeId, name, address, detail_address, phone, description, latitude, longitude, status, imageUrls, isManagerEdit } = this.data;
    const userInfo = wx.getStorageSync('userInfo') || {};
    const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
    let payload;
    if (isManagerEdit) {
      payload = {
        user_id: userInfo.id,
        address: (address || '').trim() || null,
        detail_address: (detail_address || '').trim() || null,
        phone: (phone || '').trim() || null,
        description: (description || '').trim() || null,
        status: status,
      };
      if (latitude != null && longitude != null) {
        payload.latitude = Number(latitude);
        payload.longitude = Number(longitude);
      }
    } else {
      const n = (name || '').trim();
      if (!n) {
        wx.showToast({ title: '请填写店铺名称', icon: 'none' });
        return;
      }
      const a = (address || '').trim();
      if (!a) {
        wx.showToast({ title: '请填写地址或在地图上选择位置', icon: 'none' });
        return;
      }
      if (latitude == null || longitude == null) {
        wx.showToast({ title: '请在地图上选择位置以获取经纬度', icon: 'none' });
        return;
      }
      payload = {
        user_id: userInfo.id,
        name: n,
        address: a,
        detail_address: (detail_address || '').trim() || null,
        phone: (phone || '').trim() || null,
        description: (description || '').trim() || null,
        latitude: Number(latitude),
        longitude: Number(longitude),
        status: status,
        image_urls: imageUrls,
      };
      const businessHours = this.buildBusinessHours();
      if (businessHours) payload.business_hours = businessHours;
      if (this.data.cuisineList && this.data.cuisineList.length) payload.cuisine = this.data.cuisineList;
      payload.signature_dishes = this.data.signatureDishes || [];
    }
    wx.showLoading({ title: '保存中...' });
    wx.request({
      url: `${baseUrl}/api/stores/${storeId}`,
      method: 'PUT',
      header: { 'content-type': 'application/json' },
      data: payload,
      success: (res) => {
        wx.hideLoading();
        if (res.data && res.data.code === 200) {
          wx.showToast({ title: '保存成功', icon: 'success' });
          setTimeout(() => wx.navigateBack(), 800);
        } else {
          wx.showToast({ title: (res.data && res.data.message) || '保存失败', icon: 'none' });
        }
      },
      fail: () => {
        wx.hideLoading();
        wx.showToast({ title: '网络错误', icon: 'none' });
      },
    });
  },

  deleteStore() {
    wx.showModal({
      title: '确认删除',
      content: '删除后可在后台恢复，确定要删除该店铺吗？',
      success: (res) => {
        if (!res.confirm) return;
        const storeId = this.data.storeId;
        const userInfo = wx.getStorageSync('userInfo') || {};
        const baseUrl = app.globalData.baseUrl || 'http://127.0.0.1:5000';
        wx.showLoading({ title: '删除中...' });
        wx.request({
          url: `${baseUrl}/api/stores/${storeId}`,
          method: 'DELETE',
          header: { 'content-type': 'application/json' },
          data: { user_id: userInfo.id },
          success: (req) => {
            wx.hideLoading();
            if (req.data && req.data.code === 200) {
              wx.showToast({ title: '已删除', icon: 'success' });
              setTimeout(() => wx.navigateBack(), 800);
            } else {
              wx.showToast({ title: (req.data && req.data.message) || '删除失败', icon: 'none' });
            }
          },
          fail: () => {
            wx.hideLoading();
            wx.showToast({ title: '网络错误', icon: 'none' });
          },
        });
      },
    });
  },
});
