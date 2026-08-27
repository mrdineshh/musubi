package com.econz.crm.user;

import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import com.econz.crm.common.response.ApiResponse;
import java.util.List;

@RestController
@RequestMapping("/api/v1/users")
@RequiredArgsConstructor
public class UserController {
    
    private final UserRepository userRepository;
    
    @GetMapping
    public ApiResponse<List<UserDto>> getAllUsers() {
        List<UserDto> users = userRepository.findAll().stream()
            .map(u -> new UserDto(u.getId().toString(), u.getDisplayName()))
            .toList();
        return ApiResponse.of(users);
    }
    
    public record UserDto(String id, String name) {}
}
