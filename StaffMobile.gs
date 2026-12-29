// Persistent access for the dedicated staff chat. Never return a management session.
function staffMobileChat(p) {
  const denied = () => { throw Error('自動ログインが解除されました。再ログインしてください。'); };
  if (!p || typeof p !== 'object' || !validStaffBrowserId_(p.identityId) ||
      !validStaffBrowserId_(p.browserId) || typeof p.proof !== 'string' ||
      !/^[0-9a-f]{64}$/.test(p.proof)) return denied();
  const bindings = deskBinding_(p), memberId = bindings[DESK_BINDING_];
  if (!memberId) return denied();
  const props = PropertiesService.getScriptProperties();
  const key = 'LB_MOBILE_CHAT_V1_' + memberId;
  const verify = () => {
    const member = deskMember_(memberId);
    const password = props.getProperty('LINK_CORE_ADMIN_PASSWORD');
    if (!password || !member || !member.features.includes('staff')) return denied();
    const generation = sessionGeneration_();
    const chatGeneration = props.getProperty('LB_MOBILE_CHAT_GENERATION_V1') || generation;
    const value = JSON.stringify(['mobile-chat-v1',p.identityId,p.browserId,memberId,
      member.revision,chatGeneration,p.proof]);
    const digest = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(value,password));
    return {digest,generation};
  };
  if (p.op === 'enroll') {
    return reviewLock_(() => {
      requireAdmin_(p.token,null,'staff');
      const actor = activityActor_(p.token);
      if (deskMemberId_(p.token)!==memberId || !actor ||
          actor.browserId!==p.browserId || actor.identityId!==p.identityId) return denied();
      props.setProperty(key,verify().digest);
      return {ok:true};
    });
  }
  if (p.op === 'logout') {
    return reviewLock_(() => {
      if (props.getProperty(key) === verify().digest) props.deleteProperty(key);
      return {ok:true};
    });
  }
  const state = verify();
  if (props.getProperty(key) !== state.digest) return denied();
  if (p.op === 'status') return {ok:true};
  if (!['read','send','seen'].includes(p.op)) return denied();
  // The existing chat handlers recheck permissions under their own locks.
  // This request-local handle never leaves GAS and cannot persist overnight.
  const internal = Utilities.getUuid()+Utilities.getUuid();
  storeSession_('ADMIN',internal,state.generation,{bindings,expiresAt:Date.now()+60000});
  try {
    if (p.op === 'seen') return markStaffChatRead(p.ids,p.identityId,internal);
    if (p.room !== '' && (typeof p.room !== 'string' || !/^mbx-[a-f0-9]{64}$/.test(p.room))) {
      throw Error('トーク相手を確認できません。');
    }
    if (p.op === 'send') return sendStaffChatMessage(p.message,internal,p.identityId,p.room);
    return getStaffChatMessages(internal,p.identityId,{room:p.room,limit:50,beforeRow:p.beforeRow});
  } catch (error) {
    // A browser logout may invalidate only the in-flight handle. Do not discard the device grant.
    if (error.message === '管理者ログインが必要です。ログインし直してください。' &&
        state.generation !== sessionGeneration_()) {
      throw Error('ブラウザの一括ログアウトと重なりました。もう一度お試しください。');
    }
    throw error;
  } finally {
    CacheService.getScriptCache().removeAll(['LINK_CORE_ADMIN_'+internal,DESK_BINDING_+internal]);
  }
}
