# Club registration

- International registration uses verified-email `create-club` validation and the service-only atomic club/admin/trial writer; retries never restart trials or claim existing clubs, because club creation must not grant platform authority.

- Currency choices and validation share the fixed worldwide currency-code list between web and create-club, mirrored by the provisioning writer; unknown symbols use the code, and registration never converts subscription rates, because pricing is agreed separately.
