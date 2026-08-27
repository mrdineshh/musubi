package com.econz.crm.auth;

import java.lang.annotation.*;

/**
 * Method parameter annotation to inject the currently authenticated CRM User.
 *
 * Usage in controllers:
 *   public ResponseEntity<?> myEndpoint(@CurrentUser User user) { ... }
 */
@Target(ElementType.PARAMETER)
@Retention(RetentionPolicy.RUNTIME)
@Documented
public @interface CurrentUser {
}
