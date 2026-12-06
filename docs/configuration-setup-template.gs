// 初回移行のためにGASエディタでだけ実行する一時ファイルです。
// 実際のパスワードや照合用の値をGitHubへ保存しないでください。
// 先に暗号処理を同梱したCode.gsをデプロイし、この関数はデプロイしません。
function applyConfigurationUpdate() {
  const verifier = 'ここに本人用のbcrypt照合値を入れる';
  const legacySalt = 'ここに本人用のbcrypt saltを入れる';
  installAdminAuditPasswordHash_(verifier, true, legacySalt);
  console.log('設定を更新しました。');
}

