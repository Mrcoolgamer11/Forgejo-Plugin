export const privacy = ({ forgejoUrl, contact }) => `Privacy policy - Forgejo connector

What is processed
Your Forgejo access token, ${forgejoUrl ? '' : 'the address of your Forgejo instance, '}the requests Claude makes (for example repository names, file contents, issue text) and the answers of the instance. The connecting IP address is used to limit sign-in attempts.

How it is used and stored
Only to carry out your requests. The server has no database and stores no repository content. Your token${forgejoUrl ? ' is' : ' and instance address are'} encrypted inside the sign-in tokens held by Claude. IP addresses of sign-in attempts are kept in memory for up to 10 minutes.

Third parties
Requests are sent to ${forgejoUrl ?? 'the Forgejo instance you entered'} and results are returned to Claude (Anthropic). Nothing is sold, used for advertising or training, or sent anywhere else.

Retention and removal
Sign-in tokens expire after at most about 3 months without use. Delete the access token in Forgejo to revoke access at once. Web server or proxy logs of the operator may record IP addresses and request times.

Contact
${contact || 'The operator of this server.'}
`;
