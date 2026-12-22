-- A mailbox row with auth_method 'files' holds the emails and export purchases
-- a person uploads without connecting a mail server. It has no password and no
-- OAuth grant, is never polled and is not shown as a mailbox.
ALTER TABLE email_receipt_mailboxes
  DROP CONSTRAINT IF EXISTS ck_email_receipt_mailboxes_auth_method;
ALTER TABLE email_receipt_mailboxes
  ADD CONSTRAINT ck_email_receipt_mailboxes_auth_method
  CHECK (auth_method IN ('password', 'oauth2', 'files'));

ALTER TABLE email_receipt_mailboxes
  DROP CONSTRAINT IF EXISTS ck_email_receipt_mailboxes_credentials;
ALTER TABLE email_receipt_mailboxes
  ADD CONSTRAINT ck_email_receipt_mailboxes_credentials
  CHECK (
    (auth_method = 'password'
      AND password_enc IS NOT NULL
      AND oauth_provider IS NULL
      AND oauth_refresh_token_enc IS NULL)
    OR
    (auth_method = 'oauth2'
      AND oauth_provider IS NOT NULL
      AND password_enc IS NULL)
    OR
    (auth_method = 'files'
      AND password_enc IS NULL
      AND oauth_provider IS NULL
      AND oauth_refresh_token_enc IS NULL
      AND enabled = false)
  );
