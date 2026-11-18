package com.econz.crm.auth;

import com.econz.crm.user.User;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.core.MethodParameter;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;

/**
 * Resolves @CurrentUser User parameters in controller methods
 * by reading the "authenticatedUser" attribute set by FirebaseAuthFilter.
 */
public class CurrentUserArgumentResolver implements HandlerMethodArgumentResolver {

    @Override
    public boolean supportsParameter(MethodParameter parameter) {
        return parameter.hasParameterAnnotation(CurrentUser.class)
                && User.class.isAssignableFrom(parameter.getParameterType());
    }

    @Override
    public Object resolveArgument(MethodParameter parameter,
                                  ModelAndViewContainer mavContainer,
                                  NativeWebRequest webRequest,
                                  WebDataBinderFactory binderFactory) {
        HttpServletRequest request = (HttpServletRequest) webRequest.getNativeRequest();
        Object user = request.getAttribute("authenticatedUser");
        // Several services treat "no user" as a trusted system call. A controller that asks for the current user
        // must therefore never receive null, whatever path or filter mistake let the request through.
        if (user == null) {
            throw new com.econz.crm.common.exception.UnauthorizedException("Sign in to continue.");
        }
        return user;
    }
}
